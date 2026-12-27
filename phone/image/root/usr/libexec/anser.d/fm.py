"""FM radio. The tuner sits in the Bluetooth chip; Android's driver for it
(vendor.qti.hardware.fm over hwbinder) passes on commands and what the chip says
to them. The sound never comes by here: the sound chip gets it from the tuner,
once PulseAudio's module-droid-fm has connected the two."""
import os, struct, time
from gi.repository import GLib

IF = 'vendor.qti.hardware.fm@1.0::IFmHci'
INITIALIZE, SEND, CLOSE = 1, 2, 3
READY, EVENT = 1, 2  # what the driver says to its IFmHciCallbacks
ON, OFF, SET_BAND, MUTE, STATION, SEARCH, CANCEL = (0x13 << 10 | n for n in (1, 2, 4, 5, 0xA, 0xE, 0x11))
TUNE = 0x15 << 10 | 1
TUNED, COMPLETE, STATUS, SEARCHED = 0x01, 0x0F, 0x10, 0x12  # the chip's events
LOW, HIGH = 87500, 108000  # kHz
# Radio stations there have 200 kHz each, and a stronger pre-emphasis (75 us).
WIDE = ('America/', 'US/', 'Canada/', 'Pacific/Honolulu')
SOUND = 'sink.primary_output'


class Fm:
    def __init__(self, d):
        self.d, self.client, self.on, self.at, self.module = d, None, False, None, None
        self.queue, self.sent, self.seeking, self.tries = [], None, None, 0
        if os.path.exists('/dev/hwbinder'): self.look()

    def look(self):
        """The driver may start later than this program."""
        import gbinder
        self.names = gbinder.ServiceManager('/dev/hwbinder')
        self.remote, status = self.names.get_service_sync(IF + '/default')
        if self.remote:
            self.client = gbinder.Client(self.remote, IF)
            self.me = self.names.new_local_object(IF + 'Callbacks', self.heard)
            self.death = self.remote.add_death_handler(self.gone)
            self.told()
        elif self.tries < 10: self.tries += 1; GLib.timeout_add_seconds(3, self.look)
        return False

    def told(self):
        self.d.update('fm', {'on': self.on, 'frequency': self.at and self.at / 1000, 'lower': LOW / 1000, 'upper': HIGH / 1000, 'step': 0.2 if self.wide() else 0.1})

    def wide(self):
        try: return os.path.realpath('/etc/localtime').split('zoneinfo/')[-1].startswith(WIDE)
        except OSError: return False

    def gone(self, *_):
        self.d.log('fm: the driver has ended')
        self.client, self.queue, self.sent, self.on, self.tries = None, [], None, False, 0
        self.sounds(); self.told(); GLib.timeout_add_seconds(3, self.look)

    # ---- Commands, one after the other ------------------------------------------

    def ask(self, code, fill):
        q = self.client.new_request(); fill(q)
        _reply, status = self.client.transact_sync_reply(code, q)
        if status: raise OSError(f'fm: the driver says {status}')

    def command(self, op, data=b'', then=None):
        self.queue.append((op, data, then)); self.next()

    def next(self):
        if self.sent or not self.queue: return
        self.sent = op, data, _then = self.queue.pop(0)
        packet = struct.pack('<HB', op, len(data)) + data
        self.late = GLib.timeout_add_seconds(3, lambda: self.answered(op, None) and False)
        try: self.ask(SEND, lambda q: q.init_writer().append_hidl_vec(packet, len(packet), 1))
        except OSError as e: self.d.log(e); self.answered(op, None)

    def answered(self, op, data):
        """data: what the chip says, None when it says no or nothing."""
        if not self.sent or self.sent[0] != op: return
        GLib.source_remove(self.late); then, self.sent = self.sent[2], None
        if data is None: self.d.log(f'fm: no to command {op:#x}')
        if then: then(data)
        self.next()

    def heard(self, request, code, flags):
        try:
            r = request.init_reader()
            if code == READY: GLib.idle_add(lambda s: self.ready(s) and False, r.read_int32()[1])
            elif code == EVENT:
                data = bytes(r.read_hidl_vec()); GLib.idle_add(lambda: self.event(data[0], data[2:]) and False)
        except Exception as e: self.d.log('fm:', repr(e))
        reply = self.me.new_reply(); reply.append_int32(0)
        return reply, 0

    def event(self, kind, data):
        if kind == COMPLETE: self.answered(struct.unpack_from('<H', data, 1)[0], None if data[3:4] > b'\0' else data[4:])
        elif kind == STATUS: self.answered(struct.unpack_from('<H', data, 2)[0], None if data[0] else b'')
        elif kind == TUNED: self.tuned(struct.unpack_from('<I', data, 1)[0])
        elif kind == SEARCHED: self.command(STATION, then=self.found)

    def tuned(self, frequency):
        if LOW <= frequency <= HIGH: self.at = frequency; self.told()

    def found(self, data):
        if data: self.tuned(struct.unpack_from('<I', data, 1)[0])
        done, self.seeking = self.seeking, None
        if done: done()

    # ---- On and off ----------------------------------------------------------------

    def ready(self, status):
        starts, self.starts = getattr(self, 'starts', None), None
        if not starts: return
        frequency, done, failed = starts
        if status: return failed('fm: the chip does not start')
        def tuned(data):
            if data is None: self.stop(); return failed('InvalidStateError: the radio does not start')
            self.on, self.at = True, frequency; self.told(); self.sounds(); done()
        # The signals of the station and of its text are not needed.
        self.command(ON)
        self.command(SET_BAND, struct.pack('<BBBBII', not self.wide(), not self.wide(), not self.wide(), 0, LOW, HIGH))
        self.command(MUTE, b'\0\0')
        self.command(TUNE, struct.pack('<I', frequency), tuned)

    def stop(self):
        self.on = False; self.sounds(); self.seeking = None
        def off(_data):
            try: self.ask(CLOSE, lambda q: None)
            except (OSError, AttributeError): pass
        self.command(OFF, then=off); self.told()

    def frequency(self, a): return min(max(round(float(a['frequency']) * 1000), LOW), HIGH)

    def op_fm_enable(self, a, done, failed):
        if not self.client: return failed('NotSupportedError: this phone has no radio')
        if self.on: return self.op_fm_tune(a, done, failed)
        self.starts = self.frequency(a), done, failed
        try: self.ask(INITIALIZE, lambda q: q.append_local_object(self.me))
        except OSError as e: self.starts = None; failed(str(e))

    def op_fm_disable(self, a, done, failed):
        if self.on: self.stop()
        done()

    def op_fm_tune(self, a, done, failed):
        if not self.on: return failed('InvalidStateError')
        frequency = self.frequency(a)
        def tuned(data):
            if data is None: return failed('InvalidStateError')
            self.tuned(frequency); done()
        self.command(TUNE, struct.pack('<I', frequency), tuned)

    def op_fm_seek(self, a, done, failed):
        if not self.on or self.seeking: return failed('InvalidStateError')
        self.seeking = done
        def begun(data):
            if data is None and self.seeking: self.seeking = None; failed('InvalidStateError')
        if self.wide() and (self.at - LOW) % 200:
            # It searches in steps of 200 kHz from here; that must hit the stations' places.
            self.command(TUNE, struct.pack('<I', self.at + (-100 if a.get('up') else 100)))
        self.command(SEARCH, struct.pack('<BBB', 0, 2, 0 if a.get('up') else 1), begun)

    def op_fm_stop(self, a, done, failed):
        if not self.seeking: return failed('InvalidStateError')
        self.command(CANCEL, then=lambda data: self.command(STATION, then=lambda data: (self.found(data), done())))

    # ---- Sound -----------------------------------------------------------------------

    def sounds(self):
        """The radio is silent during a call and while the phone rings."""
        want = self.on and not self.d.call and self.d.kind not in ('ringer', 'telephony', 'alarm')
        if want == bool(self.module): return
        if want:
            self.d.sound()  # not from the loudspeaker first
            made = self.d.pactl('load-module', 'module-droid-fm', 'sink=' + SOUND)
            self.module = made.stdout.strip() if made.returncode == 0 else None
            if not self.module: self.d.log('fm: no sound:', made.stderr.strip())
        else: self.d.pactl('unload-module', self.module); self.module = None

    def op_speaker_force(self, a, done, failed):
        """The loudspeaker, although headphones are plugged in."""
        self.d.forced = bool(a['on']); self.d.update('speaker', self.d.forced); self.d.sound(); done()


start = Fm
