"""Where the phone is, from Android's satellite driver (android.hardware.gnss
over hwbinder). It searches only while a page has asked for the position."""
import json, os, struct, time

IF = 'android.hardware.gnss@1.0::IGnss'
SET_CALLBACK, START, STOP, INJECT_TIME, INJECT_LOCATION, SET_MODE = 1, 2, 3, 5, 6, 8
AT, SKY, WANTS_TIME = 1, 3, 8  # what the driver says to its IGnssCallback
LAST = '/userdata/anser/gps.json'


class Gps:
    def __init__(self, d):
        self.d, self.on, self.client, self.me = d, False, None, None
        self.since, self.seen, self.used, self.last, self.kept = 0, 0, 0, None, 0
        if os.path.exists('/dev/hwbinder'): d.update('gps', True)

    def ask(self, code, *what):
        q = self.client.new_request()
        for kind, value in what: getattr(q, 'append_' + kind)(value)
        reply, status = self.client.transact_sync_reply(code, q)
        if status or not reply: raise OSError(f'gps: the driver says {status}')
        r = reply.init_reader(); r.read_int32()
        good, value = r.read_bool()
        return good and value

    def find(self):
        import gbinder
        self.names = gbinder.ServiceManager('/dev/hwbinder')
        remote, status = self.names.get_service_sync(IF + '/default')
        if not remote: raise OSError('NotSupportedError: this phone has no GPS driver')
        self.remote, self.client = remote, gbinder.Client(remote, IF)
        self.me = self.names.new_local_object(IF + 'Callback', self.heard)
        self.death = remote.add_death_handler(self.gone)
        if not self.ask(SET_CALLBACK, ('local_object', self.me)): raise OSError('gps: the driver does not listen')

    def gone(self, *_):
        self.client = None; self.d.log('gps: the driver has ended')
        if self.on:
            self.on = False
            from gi.repository import GLib
            GLib.timeout_add_seconds(3, lambda: self.begin() and False)

    def begin(self):
        if self.on: return
        if not self.client: self.find()
        # On its own, again and again, once a second.
        self.ask(SET_MODE, ('int32', 0), ('int32', 0), ('int32', 1000), ('int32', 0), ('int32', 0))
        self.time()
        self.hint()
        self.on, self.since, self.seen, self.used, self.last = self.ask(START), time.monotonic(), 0, 0, None

    def time(self):
        if time.time() < 1.7e9: return  # the clock is not set yet
        self.ask(INJECT_TIME, ('int64', int(time.time() * 1000)), ('int64', int(time.clock_gettime(time.CLOCK_BOOTTIME) * 1000)), ('int32', 1000))

    def hint(self):
        """The last place shortens the search. It never leaves the phone."""
        try: at = json.load(open(LAST))
        except (OSError, ValueError): return
        self.ask(INJECT_LOCATION, ('double', at['latitude']), ('double', at['longitude']), ('float', max(at['accuracy'], 3000.0)))

    def op_gps_use(self, a, done, failed):
        try:
            if a['on']: self.begin()
            elif self.on: self.on = False; self.ask(STOP)
        except (OSError, ImportError) as e: return failed(str(e))
        done()

    def op_gps_about(self, a, done, failed):
        done({'on': self.on, 'seconds': round(time.monotonic() - self.since) if self.on else 0, 'seen': self.seen, 'used': self.used, 'found': bool(self.last)})

    def heard(self, request, code, flags):
        try:
            if code in (AT, SKY):
                data = bytes(request.init_reader().read_buffer().data)
                self.at(data) if code == AT else self.sky(data)
            elif code == WANTS_TIME: self.time()
        except Exception as e: self.d.log('gps:', repr(e))
        reply = self.me.new_reply(); reply.append_int32(0)
        return reply, 0

    def sky(self, data):
        n, = struct.unpack_from('<I', data); size = (len(data) - 4) // 64
        flags = [data[4 + i * size + size - 4] for i in range(min(n, 64))]
        self.seen, self.used = n, sum(1 for f in flags if f & 4)

    def at(self, data):
        has, lat, lon, alt, speed, heading, near, high, _, _, when = struct.unpack_from('<H6xdddffffffq', data)
        if not has & 1 or not self.on: return
        value = {'latitude': lat, 'longitude': lon, 'accuracy': round(near, 1) if has & 16 else 100.0, 'time': when}
        if has & 2: value['altitude'] = alt
        if has & 32: value['altitudeAccuracy'] = round(high, 1)
        if has & 4: value['speed'] = round(speed, 2)
        if has & 8: value['heading'] = round(heading, 1)
        self.last = value
        self.d.tell({'event': 'location', 'at': value})
        if time.monotonic() - self.kept > 60:
            self.kept = time.monotonic()
            with open(os.open(LAST, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), 'w') as f: json.dump({k: value[k] for k in ('latitude', 'longitude', 'accuracy')}, f)


start = Gps
