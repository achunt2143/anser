"""The fingerprint reader, through Android's driver for it. The prints stay in
the chip's secure part; here are only their numbers. It learns a finger only
with a pass from the Gatekeeper, and that wants a password: ours is a random
one that nobody has to type (the page asks for the phone's own passcode)."""
import base64, json, os, struct
from gi.repository import GLib

IF = 'android.hardware.biometrics.fingerprint@2.1::IBiometricsFingerprint'
NOTIFY, BEFORE, LEARN, AFTER, CANCEL, LIST, REMOVE, FOLDER, WAIT = 1, 2, 3, 4, 6, 7, 8, 9, 10
LEARNED, FELT, SEEN, ERROR, REMOVED, LISTED = 1, 2, 3, 4, 5, 6  # what the driver says
GATE = 'android.hardware.gatekeeper@1.0::IGatekeeper'
ENROLL, VERIFY = 1, 2
WHO, GROUP = 5599, 0
KEPT = '/userdata/anser/finger.json'
STORE = '/data/vendor_de/0/anser-fingers'  # as the driver sees it
CANCELED = 5
TRIES, ALL_TRIES, PAUSE = 5, 20, 30


class Finger:
    def __init__(self, d):
        self.d, self.client, self.tries = d, None, 0
        self.adding, self.wanted, self.waiting, self.missed, self.listed = None, False, False, 0, set()
        try: self.kept = json.load(open(KEPT))
        except (OSError, ValueError): self.kept = {'fingers': []}
        if os.path.exists('/dev/hwbinder'): self.look()

    def look(self):
        """The driver may start later than this program."""
        import gbinder
        self.names = gbinder.ServiceManager('/dev/hwbinder')
        self.remote, _status = self.names.get_service_sync(IF + '/default')
        if self.remote:
            self.client = gbinder.Client(self.remote, IF)
            self.me = self.names.new_local_object(IF + 'ClientCallback', self.heard)
            self.death = self.remote.add_death_handler(self.gone)
            try:
                folder = '/android' + STORE
                if not os.path.isdir(folder): os.mkdir(folder, 0o700); os.chown(folder, 1000, 1000)
                self.ask(NOTIFY, lambda q: q.append_local_object(self.me))
                self.order(FOLDER, lambda q: (q.append_int32(GROUP), q.append_hidl_string(STORE)))
                self.told(); self.listed = set(); self.order(LIST)
                if self.wanted: self.wait()
            except OSError as e: self.d.log(e); self.client = None
        elif self.tries < 10: self.tries += 1; GLib.timeout_add_seconds(3, self.look)
        return False

    def gone(self, *_):
        self.d.log('finger: the driver has ended')
        self.client, self.adding, self.waiting, self.tries = None, None, False, 0
        self.told(); GLib.timeout_add_seconds(3, self.look)

    def told(self):
        self.d.update('finger', {'fingers': self.kept['fingers'], 'adding': self.adding and self.adding['part']})

    def keep(self):
        with open(os.open(KEPT + '.new', os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), 'w') as f: json.dump(self.kept, f)
        os.replace(KEPT + '.new', KEPT); self.told()

    # ---- The driver ------------------------------------------------------------------

    def ask(self, code, fill=None, client=None):
        client = client or self.client
        if not client: raise OSError('NotSupportedError: no fingerprint reader')
        q = client.new_request()
        if fill: fill(q)
        reply, status = client.transact_sync_reply(code, q)
        if status or not reply: raise OSError(f'finger: the driver says {status}')
        self.reply, r = reply, reply.init_reader()  # the reader needs the reply
        if r.read_int32()[1]: raise OSError(f'finger: the driver refuses {code}')
        return r

    def order(self, code, fill=None):
        """For those that answer with an error number."""
        wrong = self.ask(code, fill).read_int32()[1]
        if wrong: raise OSError(f'finger: error {wrong} from {code}')

    def heard(self, request, code, flags):
        try:
            r = request.init_reader(); r.read_uint64()  # which reader
            if code in (LEARNED, REMOVED, LISTED): what = [r.read_uint32()[1] for _ in range(3)]
            elif code == SEEN: what = [r.read_uint32()[1]]
            else: what = [r.read_int32()[1], r.read_int32()[1]]
            GLib.idle_add(lambda: self.said(code, *what) and False)
        except Exception as e: self.d.log('finger:', repr(e))
        reply = self.me.new_reply(); reply.append_int32(0)
        return reply, 0

    def said(self, code, a, b=0, left=0):
        if code == LEARNED and self.adding: self.learned(a, left)
        elif code == SEEN and self.waiting: self.seen(a)
        elif code == REMOVED and a: self.forget(a)
        elif code == LISTED:
            if a: self.listed.add(a)
            if not left: self.kept['fingers'] = [f for f in self.kept['fingers'] if f['id'] in self.listed]; self.keep()
        elif code == ERROR and a != CANCELED:
            self.d.log('finger: error', a, b)
            if self.adding: self.end('InvalidStateError: the reader has stopped')
            elif self.waiting: self.waiting = False; GLib.timeout_add_seconds(2, lambda: self.wait() and False)

    # ---- The pass ----------------------------------------------------------------------

    def gate(self, code, fill):
        import gbinder
        remote, _status = self.names.get_service_sync(GATE + '/default')
        if not remote: raise OSError('NotSupportedError: no gatekeeper')
        r = self.ask(code, fill, gbinder.Client(remote, GATE))
        status, _timeout, _where, size = struct.unpack_from('<iIQI', bytes(r.read_hidl_struct1(24)))
        if status < 0: raise OSError(f'finger: the gatekeeper says {status}')
        return bytes(r.read_buffer().data)[:size] if size else b''

    def pass_for(self, challenge, again=True):
        def bytes_to(q, *parts):
            w = q.init_writer()
            for p in parts: w.append_hidl_vec(p, len(p), 1)
        if 'handle' not in self.kept:
            password = os.urandom(32)
            def enroll(q): q.append_int32(WHO); bytes_to(q, b'', b'', password)
            self.kept.update(password=base64.b64encode(password).decode(), handle=base64.b64encode(self.gate(ENROLL, enroll)).decode()); self.keep()
        password, handle = base64.b64decode(self.kept['password']), base64.b64decode(self.kept['handle'])
        def verify(q): q.append_int32(WHO); q.append_int64(challenge); bytes_to(q, handle, password)
        try: return self.gate(VERIFY, verify)
        except OSError:
            if not again: raise
            del self.kept['handle']; return self.pass_for(challenge, False)

    # ---- Learning a finger ----------------------------------------------------------------

    def op_finger_add(self, a, done, failed):
        if self.adding: return failed('InvalidStateError')
        try:
            self.rest()
            r = self.ask(BEFORE); challenge = r.read_uint64()[1]
            token = self.pass_for(challenge)
            if len(token) != 69: raise OSError(f'finger: a pass of {len(token)} bytes')
            def learn(q): q.init_writer().append_buffer_object(token); q.append_int32(GROUP); q.append_int32(60)
            self.order(LEARN, learn)
        except OSError as e: self.d.log(e); return failed(str(e))
        self.adding = {'part': 0, 'all': 0, 'done': done, 'failed': failed}; self.told()

    def learned(self, finger, left):
        self.adding['all'] = self.adding['all'] or left + 1
        self.adding['part'] = round(1 - left / self.adding['all'], 2)
        if left: return self.told()
        taken = {f['number'] for f in self.kept['fingers']}
        self.kept['fingers'].append({'id': finger, 'number': next(n for n in range(1, 99) if n not in taken)})
        self.end(); self.keep()

    def end(self, why=None):
        adding, self.adding = self.adding, None
        try: self.ask(AFTER)
        except OSError as e: self.d.log(e)
        self.told()
        if why: adding['failed'](why)
        else: adding['done']()

    def op_finger_stop(self, a, done, failed):
        if self.adding:
            try: self.ask(CANCEL)
            except OSError as e: self.d.log(e)
            self.end('AbortError')
        done()

    def op_finger_remove(self, a, done, failed):
        try: self.order(REMOVE, lambda q: (q.append_int32(GROUP), q.append_int32(int(a['id']))))
        except OSError as e: return failed(str(e))
        self.forget(int(a['id'])); done()

    def forget(self, finger):
        self.kept['fingers'] = [f for f in self.kept['fingers'] if f['id'] != finger]; self.keep()

    # ---- Waiting for one of them -------------------------------------------------------------

    def op_finger_wait(self, a, done, failed):
        self.wanted = bool(a['on'])
        if not self.wanted: self.missed = 0; self.rest()
        else: self.wait()
        done()

    def wait(self):
        if not self.wanted or self.waiting or self.adding or not self.client or not self.kept['fingers'] or self.missed >= ALL_TRIES: return
        try: self.order(WAIT, lambda q: (q.append_int64(0), q.append_int32(GROUP))); self.waiting = True
        except OSError as e: self.d.log(e)

    def rest(self):
        if not self.waiting: return
        self.waiting = False
        try: self.ask(CANCEL)
        except OSError as e: self.d.log(e)

    def seen(self, finger):
        if any(f['id'] == finger for f in self.kept['fingers']):
            self.missed, self.wanted = 0, False; self.rest()
            return self.d.tell({'event': 'finger', 'what': 'match'})
        self.missed += 1
        self.d.tell({'event': 'finger', 'what': 'miss', 'left': max(ALL_TRIES - self.missed, 0)})
        if self.missed % TRIES == 0: self.rest(); GLib.timeout_add_seconds(PAUSE, lambda: self.wait() and False)


start = Finger
