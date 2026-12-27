"""Bluetooth, through BlueZ: devices, pairing, music, sending and receiving files.

Android's driver is behind bluebinder, which gives the kernel an ordinary
adapter. Both only run once Bluetooth has been switched on."""
import os, re, shutil, subprocess, time
import dbus, dbus.service
from gi.repository import GLib

BLUEZ, OBEX = 'org.bluez', 'org.bluez.obex'
PROPS = 'org.freedesktop.DBus.Properties'
UUID = '-0000-1000-8000-00805f9b34fb'
PROFILES = {'a2dp': '0000110b' + UUID, 'hfp': '0000111e' + UUID, 'hid': '00001124' + UUID}
OUTBOX, SDCARD = '/userdata/anser/run/profile/rhea/outbox/', '/userdata/anser/run/profile/rhea/sdcard/'
INBOX = '/userdata/anser/inbox'
USER = 5599


def fault(name, text=''): return dbus.DBusException(text or name, name=name)


class Agent(dbus.service.Object):
    """BlueZ asks here while pairing. The question goes to the person."""
    PATH, FACE = '/org/anser/bluetooth', 'org.bluez.Agent1'

    def __init__(self, bus, part): super().__init__(bus, self.PATH); self.part = part

    @dbus.service.method(FACE, in_signature='o', out_signature='s', async_callbacks=('ok', 'bad'))
    def RequestPinCode(self, device, ok, bad): self.part.ask('enterpincode', device, lambda a: ok(str(a['pin'])), bad)

    @dbus.service.method(FACE, in_signature='o', out_signature='u', async_callbacks=('ok', 'bad'))
    def RequestPasskey(self, device, ok, bad): self.part.ask('enterpincode', device, lambda a: ok(dbus.UInt32(int(a['pin']))), bad)

    @dbus.service.method(FACE, in_signature='ouq')
    def DisplayPasskey(self, device, key, entered):
        if not entered: self.part.ask('displaypasskey', device, None, None, f'{int(key):06d}')

    @dbus.service.method(FACE, in_signature='os')
    def DisplayPinCode(self, device, pin): self.part.ask('displaypasskey', device, None, None, str(pin))

    @dbus.service.method(FACE, in_signature='ou', async_callbacks=('ok', 'bad'))
    def RequestConfirmation(self, device, key, ok, bad): self.part.ask('confirmation', device, lambda a: ok(), bad, f'{int(key):06d}')

    @dbus.service.method(FACE, in_signature='o', async_callbacks=('ok', 'bad'))
    def RequestAuthorization(self, device, ok, bad): self.part.ask('consent', device, lambda a: ok(), bad)

    @dbus.service.method(FACE, in_signature='os')
    def AuthorizeService(self, device, uuid):
        if not self.part.things.get(str(device), {}).get('Paired'): raise fault('org.bluez.Error.Rejected')

    @dbus.service.method(FACE)
    def Cancel(self): self.part.asked_enough()

    @dbus.service.method(FACE)
    def Release(self): pass


class FileAgent(dbus.service.Object):
    """obexd asks here whether a file may come in."""
    PATH, FACE = '/org/anser/files', 'org.bluez.obex.Agent1'

    def __init__(self, bus, part): super().__init__(bus, self.PATH); self.part = part

    @dbus.service.method(FACE, in_signature='o', out_signature='s', async_callbacks=('ok', 'bad'))
    def AuthorizePush(self, transfer, ok, bad): self.part.file_offered(str(transfer), ok, bad)

    @dbus.service.method(FACE)
    def Cancel(self): self.part.offered = None

    @dbus.service.method(FACE)
    def Release(self): pass


class Bluetooth:
    def __init__(self, d):
        self.d, self.bus = d, d.bus
        self.things, self.adapter, self.question, self.changing, self.offered, self.transfers = {}, None, None, None, None, {}
        self.number = 0; self.wanted = False; self.hope = 0
        if not os.path.exists('/usr/sbin/bluebinder') and not os.environ.get('ANSER_BLUETOOTH'): return
        self.agent, self.files = Agent(self.bus, self), FileAgent(self.bus, self)
        self.publish()
        self.bus.add_signal_receiver(self.added, 'InterfacesAdded', 'org.freedesktop.DBus.ObjectManager', BLUEZ)
        self.bus.add_signal_receiver(self.removed, 'InterfacesRemoved', 'org.freedesktop.DBus.ObjectManager', BLUEZ)
        self.bus.add_signal_receiver(self.changed, 'PropertiesChanged', PROPS, BLUEZ, path_keyword='path')
        self.bus.add_signal_receiver(self.transfer_changed, 'PropertiesChanged', PROPS, OBEX, path_keyword='path')
        self.bus.watch_name_owner(BLUEZ, self.came)
        self.bus.watch_name_owner(OBEX, self.files_came)

    def of(self, path, face, name=BLUEZ): return dbus.Interface(self.bus.get_object(name, path, introspect=False), face)
    def set(self, path, face, key, value, **more): self.of(path, PROPS).Set(face, key, type(value)(value, variant_level=1), **more)
    def tell(self, kind, **more): self.d.tell({'event': 'bluetooth', 'kind': kind, **more})
    def wake(self, message, detail): self.d.tell({'event': 'bluetooth', 'message': message, 'detail': detail})

    # ---- What BlueZ has -----------------------------------------------------

    def came(self, owner):
        if not owner: self.missed()
        self.things, self.adapter = {}, None
        if owner:
            try:
                for path, faces in self.of('/', 'org.freedesktop.DBus.ObjectManager').GetManagedObjects().items(): self.added(path, faces)
            except dbus.DBusException as e: self.d.log('BlueZ:', e)
        self.publish()

    def missed(self):
        """It went off, and nobody switched it off: a service had to start again.
        It is switched on again, and shown as starting until then."""
        if not self.wanted or not self.on or self.changing is not None: return
        self.hope = time.monotonic() + 20
        GLib.timeout_add_seconds(1, lambda: self.wanted and not self.on and self.adapter and self.power(True) and False)
        GLib.timeout_add_seconds(21, lambda: self.publish() and False)

    def added(self, path, faces):
        path = str(path)
        if 'org.bluez.AgentManager1' in faces:
            m = self.of(path, 'org.bluez.AgentManager1')
            m.RegisterAgent(dbus.ObjectPath(Agent.PATH), 'KeyboardDisplay', reply_handler=lambda: m.RequestDefaultAgent(dbus.ObjectPath(Agent.PATH), reply_handler=lambda: None, error_handler=lambda e: self.d.log('BlueZ:', e)),
                            error_handler=lambda e: self.d.log('BlueZ:', e))
        for face in ('org.bluez.Adapter1', 'org.bluez.Device1'):
            if face in faces: self.things[path] = {**self.d.plain(faces[face]), 'face': face}
        if 'org.bluez.Adapter1' in faces and not self.adapter:
            self.adapter = path
            if self.wanted: self.power(True)
        thing = self.things.get(path)
        if thing and thing['face'].endswith('Device1') and self.on: self.found(path)
        self.publish()

    def removed(self, path, faces):
        if any(f in faces for f in ('org.bluez.Adapter1', 'org.bluez.Device1')): self.things.pop(str(path), None)
        if path == self.adapter: self.adapter = None
        self.publish()

    def changed(self, face, values, gone, path=None):
        thing = self.things.get(str(path))
        if not thing or thing['face'] != face: return
        values = self.d.plain(values)
        if str(path) == self.adapter and values.get('Powered') is False: self.missed()
        thing.update(values)
        for name in gone: thing.pop(str(name), None)
        if face.endswith('Device1'):
            if values.get('Paired'): self.set(path, face, 'Trusted', dbus.Boolean(True), reply_handler=lambda: None, error_handler=lambda e: None)
            if values.get('Paired') or 'Connected' in values: self.asked_enough(path)
            if 'Name' in values or 'Class' in values: self.found(str(path))
            if 'Connected' in values: GLib.timeout_add(700, self.sound)
        if set(values) - {'RSSI', 'TxPower', 'ManufacturerData', 'ServiceData', 'AdvertisingFlags'}: self.publish()

    def found(self, path):
        """Most things in the air have no name: nobody could tell what they are."""
        t = self.things[path]
        if t.get('Name') and not t.get('Paired'): self.tell('found', device=self.describe(path))

    @property
    def on(self): return bool(self.adapter and self.things.get(self.adapter, {}).get('Powered'))

    def describe(self, path):
        t = self.things[path]; k = t.get('Class', 0); uuids = t.get('UUIDs', [])
        kind = t.get('Icon', '')
        if not k:  # Low-energy devices have no class, but BlueZ names their kind.
            k = {'phone': 0x20c, 'computer': 0x104, 'input-keyboard': 0x540, 'input-mouse': 0x580, 'input-gaming': 0x508, 'audio-headset': 0x404, 'audio-headphones': 0x418}.get(kind, 0)
        linked = t.get('Connected') and t.get('Paired')
        return {'address': t['Address'], 'name': t.get('Name') or '', 'paired': t.get('Paired', False), 'uuids': uuids,
                'cod': {'majorServiceClass': k >> 13, 'majorDeviceClass': k >> 8 & 31, 'minorDeviceClass': k >> 2 & 63},
                'connected': bool(linked), 'profiles': {p: bool(linked and u in uuids and self.uses(path, p)) for p, u in PROFILES.items()}}

    def uses(self, path, profile):
        """Connected is not enough: a phone is connected, but not to be played to."""
        if profile == 'a2dp': return any(s for s in self.sinks if path.rsplit('dev_', 1)[-1] in s)
        return profile == 'hid'

    sinks = ()

    def publish(self):
        a = self.things.get(self.adapter) or {}
        state = {True: 'enabling', False: 'disabling'}[self.changing] if self.changing is not None else 'enabled' if self.on else 'enabling' if self.wanted and time.monotonic() < self.hope else 'disabled'
        devices = [self.describe(p) for p, t in self.things.items() if t['face'].endswith('Device1') and t.get('Paired')] if self.on else []
        self.d.update('bluetooth', {'state': state, 'address': a.get('Address', ''), 'name': a.get('Alias') or self.d.setting('bluetooth.name', 'Anser'),
                                    'discoverable': bool(self.on and a.get('Discoverable')), 'discovering': bool(self.on and a.get('Discovering')), 'devices': devices})

    # ---- On and off -----------------------------------------------------------

    def op_bluetooth_enable(self, a, done, failed):
        on = bool(a['on']); self.wanted = on
        if on == self.on and self.changing is None: return done()
        self.changing = on; self.publish()
        limit = time.monotonic() + 15
        def check():
            if self.on == on: self.changing = None; self.publish(); done(); return False
            if time.monotonic() < limit: return True
            self.changing = None; self.publish(); failed('Bluetooth does not answer'); return False
        if on:
            # The driver looks at the switch when it starts, so that comes first.
            subprocess.run(['rfkill', 'unblock', 'bluetooth'])
            subprocess.Popen(['systemctl', 'start', '--no-block', 'bluebinder', 'bluetooth', 'anser-files'])
        if self.adapter: self.power(on)
        GLib.timeout_add(150, check)

    def power(self, on, again=6):
        def bad(e):
            if again and self.wanted == on and self.adapter: GLib.timeout_add(700, lambda: self.power(on, again - 1) and False)
            else: self.d.log('Bluetooth power:', e)
        def named(*_):
            self.set(self.adapter, 'org.bluez.Adapter1', 'Powered', dbus.Boolean(on), reply_handler=lambda: None, error_handler=bad)
        if on: subprocess.run(['rfkill', 'unblock', 'bluetooth'])
        if on: self.set(self.adapter, 'org.bluez.Adapter1', 'Alias', dbus.String(self.d.setting('bluetooth.name', 'Anser')), reply_handler=named, error_handler=named)
        else: named()

    def op_bluetooth_name(self, a, done, failed):
        name = str(a['name']).strip()[:60]
        if not name: return failed('no name')
        self.d.keep('bluetooth.name', name)
        if self.adapter: self.set(self.adapter, 'org.bluez.Adapter1', 'Alias', dbus.String(name), reply_handler=done, error_handler=failed)
        else: self.publish(); done()

    def op_bluetooth_discoverable(self, a, done, failed):
        if not self.on: return failed('Bluetooth is off')
        self.set(self.adapter, 'org.bluez.Adapter1', 'Discoverable', dbus.Boolean(a['on']), reply_handler=done, error_handler=failed)

    def op_bluetooth_discover(self, a, done, failed):
        if not self.on: return failed('Bluetooth is off')
        one = self.of(self.adapter, 'org.bluez.Adapter1')
        self.search = turn = object()
        if a['on']:
            def go(*_):
                done()
                for p, t in list(self.things.items()):
                    if t['face'].endswith('Device1') and 'RSSI' in t: self.found(p)
                # Nobody needs a search for ever, and it drains the battery.
                GLib.timeout_add_seconds(30, lambda: self.search is turn and self.on and one.StopDiscovery(reply_handler=lambda: None, error_handler=lambda e: None) and False)
            one.StartDiscovery(reply_handler=go, error_handler=lambda e: go() if e.get_dbus_name().endswith('InProgress') else failed(e))
        else: one.StopDiscovery(reply_handler=done, error_handler=lambda e: done())

    # ---- One device -------------------------------------------------------------

    def path(self, address):
        if self.on:
            for p, t in self.things.items():
                if t['face'].endswith('Device1') and t['Address'] == str(address).upper(): return p
        raise LookupError('NotFoundError: this device is not in reach')

    def op_bluetooth_pair(self, a, done, failed):
        path = self.path(a['address']); face = self.of(path, 'org.bluez.Device1')
        def ok():
            done(); GLib.timeout_add(1500, lambda: self.connect(path, lambda *_: None, lambda e: None) and False)
        face.Pair(reply_handler=ok, error_handler=lambda e: done() if e.get_dbus_name().endswith('AlreadyExists') else failed(e.get_dbus_message()), timeout=90)

    def op_bluetooth_unpair(self, a, done, failed):
        self.of(self.adapter, 'org.bluez.Adapter1').RemoveDevice(dbus.ObjectPath(self.path(a['address'])), reply_handler=done, error_handler=failed)

    def op_bluetooth_connect(self, a, done, failed):
        self.connect(self.path(a['address']), done, lambda e: failed(e.get_dbus_message()))

    def connect(self, path, done, failed):
        """Something that can play music is asked for that first: a computer
        would otherwise offer to play its own here."""
        face = self.of(path, 'org.bluez.Device1'); everything = lambda *_: face.Connect(reply_handler=done, error_handler=failed, timeout=40)
        if PROFILES['a2dp'] in self.things.get(path, {}).get('UUIDs', []): face.ConnectProfile(PROFILES['a2dp'], reply_handler=done, error_handler=everything, timeout=40)
        else: everything()

    def op_bluetooth_disconnect(self, a, done, failed):
        self.of(self.path(a['address']), 'org.bluez.Device1').Disconnect(reply_handler=done, error_handler=lambda e: failed(e.get_dbus_message()), timeout=20)

    # ---- Questions while pairing --------------------------------------------------

    def ask(self, method, path, ok, bad, passkey=''):
        self.asked_enough()
        self.number += 1; t = self.things.get(str(path), {})
        self.question = {'id': self.number, 'method': method, 'passkey': passkey, 'address': t.get('Address', ''), 'deviceName': t.get('Alias', '')}
        self.answers = (ok, bad, str(path))
        self.wake('bluetooth-pairing-request', {}); self.tell('asking', question=self.question)

    def asked_enough(self, path=None):
        if self.question and (path is None or self.answers[2] == str(path)): self.question = None; self.tell('aborted')

    def op_bluetooth_question(self, a, done, failed): done(self.question)

    def op_bluetooth_answer(self, a, done, failed):
        if not self.question or self.question['id'] != a['id']: return failed('this question is no longer open')
        (ok, bad, path), self.question = self.answers, None
        if a.get('ok'):
            if ok: ok(a)
        elif bad: bad(fault('org.bluez.Error.Rejected'))
        else: self.of(path, 'org.bluez.Device1').CancelPairing(reply_handler=lambda: None, error_handler=lambda e: None)
        done()

    # ---- Music ----------------------------------------------------------------------

    def sound(self):
        """A connected headset takes the sound over; without it the phone does."""
        try: names = [l.split('\t')[1] for l in self.d.pactl('list', 'short', 'sinks').stdout.splitlines() if l.count('\t') > 1]
        except (subprocess.TimeoutExpired, OSError): return False
        found = tuple(n for n in names if n.startswith('bluez_'))
        if found != self.sinks: self.sinks = found; self.d.sound_goes_to(found[0] if found else None); self.publish()
        elif not found and any(t.get('Connected') and PROFILES['a2dp'] in t.get('UUIDs', []) for t in self.things.values()):
            self.tries = getattr(self, 'tries', 0) + 1
            if self.tries < 8: GLib.timeout_add(1000, self.sound)  # the link for music comes a little later
        else: self.tries = 0
        return False

    # ---- Files ------------------------------------------------------------------------

    def files_came(self, owner):
        if owner:
            os.makedirs(INBOX, exist_ok=True)
            try: self.of('/org/bluez/obex', 'org.bluez.obex.AgentManager1', OBEX).RegisterAgent(dbus.ObjectPath(FileAgent.PATH), reply_handler=lambda: None, error_handler=lambda e: self.d.log('files:', e))
            except dbus.DBusException as e: self.d.log('files:', e)

    def op_bluetooth_send(self, a, done, failed):
        path = os.path.realpath(str(a['path']))
        if not re.match(re.escape(OUTBOX) + r'\d+/[^/]+$', path) or not os.path.isfile(path): return failed('NotFoundError')
        address = str(a['address']).upper(); self.path(address)
        client = self.of('/org/bluez/obex', 'org.bluez.obex.Client1', OBEX)
        info = {'address': address, 'received': False, 'fileName': os.path.basename(path), 'fileLength': os.path.getsize(path), 'contentType': str(a.get('type', ''))}
        def bad(e):
            shutil.rmtree(os.path.dirname(path), ignore_errors=True); self.wake('bluetooth-opp-transfer-complete', {**info, 'success': False}); failed(getattr(e, 'get_dbus_message', lambda: e)())
        def opened(session):
            def started(transfer, props):
                self.wake('bluetooth-opp-transfer-start', info)
                self.transfers[str(transfer)] = {'info': info, 'path': path, 'session': session,
                                                   'end': lambda good: done() if good else failed('the other side stopped it')}
                if props.get('Status') in ('complete', 'error'): self.transfer_changed('org.bluez.obex.Transfer1', props, [], path=transfer)
            self.of(session, 'org.bluez.obex.ObjectPush1', OBEX).SendFile(path, reply_handler=started, error_handler=bad, timeout=60)
        client.CreateSession(address, dbus.Dictionary({'Target': 'opp'}, signature='sv'), reply_handler=opened, error_handler=bad, timeout=40)

    def file_offered(self, transfer, ok, bad):
        p = self.d.plain(self.of(transfer, PROPS, OBEX).GetAll('org.bluez.obex.Transfer1'))
        s = self.d.plain(self.of(p['Session'], PROPS, OBEX).GetAll('org.bluez.obex.Session1'))
        name = re.sub(r'[/\x00-\x1f]', '_', p.get('Name') or 'file').lstrip('.')[:120] or 'file'
        info = {'address': s.get('Destination', ''), 'received': True, 'fileName': name, 'fileLength': p.get('Size', 0), 'contentType': p.get('Type', '')}
        self.offered = (transfer, info, ok, bad); self.wake('bluetooth-opp-receiving-file-confirmation', info)

    def op_bluetooth_receive(self, a, done, failed):
        if not self.offered: return failed('there is no file')
        (transfer, info, ok, bad), self.offered = self.offered, None
        if a.get('ok'):
            path = os.path.join(INBOX, f'{int(time.time() * 1000)}'); ok(path)
            self.transfers[transfer] = {'info': info, 'path': path, 'end': lambda good: None}; self.wake('bluetooth-opp-transfer-start', info)
        else: bad(fault('org.bluez.obex.Error.Rejected'))
        done()

    def op_bluetooth_stop(self, a, done, failed):
        for path, t in list(self.transfers.items()):
            if t['info']['address'] == str(a['address']).upper(): self.of(path, 'org.bluez.obex.Transfer1', OBEX).Cancel(reply_handler=lambda: None, error_handler=lambda e: None)
        done()

    def transfer_changed(self, face, values, gone, path=None):
        t = self.transfers.get(str(path)); info = t and t['info']
        if not t: return
        if 'Transferred' in values: self.wake('bluetooth-opp-update-progress', {'address': info['address'], 'received': info['received'], 'processedLength': int(values['Transferred']), 'fileLength': info['fileLength']})
        if values.get('Status') not in ('complete', 'error'): return
        del self.transfers[str(path)]; good = values['Status'] == 'complete'
        if info['received'] and good:
            folder = SDCARD + 'Download/Bluetooth'
            for f in (SDCARD + 'Download', folder):
                if not os.path.isdir(f): os.mkdir(f); os.chown(f, USER, -1)
            stem, dot, end = info['fileName'].rpartition('.'); n = 1
            while os.path.lexists(f'{folder}/{info["fileName"]}'): info['fileName'] = f'{stem or end}({n}){dot + end if stem else ""}'; n += 1
            shutil.move(t['path'], f'{folder}/{info["fileName"]}'); os.chown(f'{folder}/{info["fileName"]}', USER, -1); os.chmod(f'{folder}/{info["fileName"]}', 0o644)
        elif info['received']:
            if os.path.exists(t['path']): os.unlink(t['path'])
        else: shutil.rmtree(os.path.dirname(t['path']), ignore_errors=True)
        if 'session' in t:
            self.of('/org/bluez/obex', 'org.bluez.obex.Client1', OBEX).RemoveSession(dbus.ObjectPath(t['session']), reply_handler=lambda: None, error_handler=lambda e: None)
        self.wake('bluetooth-opp-transfer-complete', {**info, 'success': good}); t['end'](good)


start = Bluetooth
