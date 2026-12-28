#!/usr/bin/env python3
"""Which access point mobile data gets, on the computer: phone.py with the
stand-in modem, on a bus of their own. Without arguments it does all of it."""
import json, os, subprocess, sys, tempfile, threading, time
here = os.path.dirname(os.path.realpath(__file__))
if 'APN_TEST' not in os.environ:
    sys.exit(subprocess.run(['dbus-run-session', '--', 'sh', '-c', 'export APN_TEST=1 DBUS_SYSTEM_BUS_ADDRESS="$DBUS_SESSION_BUS_ADDRESS"; exec python3 "$0"', os.path.realpath(__file__)]).returncode)

import importlib.util
import dbus, dbus.service
from dbus.mainloop.glib import DBusGMainLoop
from gi.repository import GLib
DBusGMainLoop(set_as_default=True); bus = dbus.SystemBus()
spec = importlib.util.spec_from_file_location('phone', here + '/../image/root/usr/libexec/anser.d/phone.py'); part = importlib.util.module_from_spec(spec)
sys.dont_write_bytecode = True; spec.loader.exec_module(part)
modem = subprocess.Popen([sys.executable, '-u', here + '/fake_modem.py'], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
said = []; threading.Thread(target=lambda: [said.append(l.split(' ', 1)[1].strip()) for l in modem.stdout], daemon=True).start()


class Connman(dbus.service.Object):
    """Only the switch. As the real one, it puts ofono's side on again whenever that goes off."""
    on = hide = False
    @dbus.service.method('net.connman.Manager', out_signature='a(oa{sv})')
    def GetTechnologies(self): return dbus.Array([], signature='(oa{sv})') if self.hide else [(dbus.ObjectPath('/cellular'), {'Type': 'cellular', 'Powered': dbus.Boolean(self.on)})]
    @dbus.service.method('net.connman.Manager', out_signature='a(oa{sv})')
    def GetServices(self): return dbus.Array([(dbus.ObjectPath('/service'), {'Type': 'cellular', 'State': Service.state})] if Service.there else [], signature='(oa{sv})')

class Switch(dbus.service.Object):
    @dbus.service.method('net.connman.Technology', in_signature='sv')
    def SetProperty(self, name, value): Connman.on = bool(value)

class Service(dbus.service.Object):
    """Connects at the second try. As the real one, it takes AutoConnect only after that."""
    there, state, tries, auto = False, 'idle', 0, False
    @dbus.service.method('net.connman.Service')
    def Connect(self):
        Service.tries += 1
        if Service.tries < 2: raise dbus.exceptions.DBusException('no', name='net.connman.Error.Failed')
        Service.state = 'ready'
    @dbus.service.method('net.connman.Service', in_signature='sv')
    def SetProperty(self, name, value):
        if Service.state != 'ready': raise dbus.exceptions.DBusException('no', name='net.connman.Error.InvalidService')
        Service.auto = bool(value)

class Devices:
    """What anser-devices is to its parts."""
    def __init__(self): self.bus, self.kept, self.on_kernel = bus, {}, []
    def setting(self, name, other=None): return json.loads(json.dumps(self.kept)).get(name, other)
    def keep(self, name, value): self.kept[name] = value
    def log(self, *what): print('  log:', *what)
    def __getattr__(self, name): return lambda *a, **k: None
    def plain(self, v):
        if isinstance(v, dbus.Boolean): return bool(v)
        if isinstance(v, dict): return {str(k): self.plain(x) for k, x in v.items()}
        if isinstance(v, (list, tuple)): return [self.plain(x) for x in v]
        return str(v) if isinstance(v, str) else int(v) if isinstance(v, int) else v

def fake(face, method, *a): dbus.Interface(bus.get_object('org.ofono', '/fake', introspect=False), 'org.ofono.' + face).get_dbus_method(method)(*a, reply_handler=lambda *_: None, error_handler=print)
def heard(name, value, **_):
    if name == 'Powered' and not value: fake('ConnectionManager', 'SetProperty', 'Powered', dbus.Boolean(True, variant_level=1))
bus.add_signal_receiver(heard, 'PropertyChanged', 'org.ofono.ConnectionManager')

loop = GLib.MainLoop()
def wait(seconds): GLib.timeout_add(int(seconds * 1000), loop.quit); loop.run()
def points():
    got = []; dbus.Interface(bus.get_object('org.ofono', '/fake', introspect=False), 'org.ofono.ConnectionManager').GetContexts(reply_handler=lambda a: got.append(a), error_handler=print); wait(.2)
    return str(got[0][0][1]['AccessPointName'])

for _ in range(50):
    if bus.name_has_owner('org.ofono'): break
    time.sleep(.1)
name = dbus.service.BusName('net.connman', bus); Connman(bus, '/'); Switch(bus, '/cellular'); Service(bus, '/service')
bad = 0
def expect(what, point, on, resets):
    global bad
    wait(1.2); now = (points(), Connman.on, sum('as provisioned' in s for s in said)); ok = now == (point, on, resets); bad += not ok
    print('ok  ' if ok else 'BAD ', what, '' if ok else f'{now}, not {(point, on, resets)}')
tell = lambda phone, on, apn: phone.op_modem_data({'on': on, 'roaming': False, 'apn': apn}, lambda *a: None, print)

d = Devices(); phone = part.Phone(d); switched = lambda: sum('ConnectionManager Powered 0' in s for s in said); expect('Rhea has not said anything: nothing is touched', 'goose.lte', False, 0)
tell(phone, False, None); expect('an older Anser may have written there: once as provisioned', 'goose.lte', False, 1)
tell(phone, True, None); expect('data on, with the one of the card', 'goose.lte', True, 1)
tell(phone, True, {'apn': 'mine.net', 'user': 'gray', 'password': ''}); expect('one that somebody chose', 'mine.net', True, 1)
d2 = Devices(); d2.kept = d.kept; phone2 = part.Phone(d2); expect('the service starts again: the choice stays', 'mine.net', True, 1)
tell(phone, True, None); expect('back to Automatic, while data is on', 'goose.lte', True, 2)
tell(phone, False, None); expect('data off', 'goose.lte', False, 2)
bad += (kept := str(d.kept)).count('001010000000000'); print('ok   the card is not named in what is kept' if '001010000000000' not in kept else 'BAD  the card is named')

# Data is on already, and nobody noted yet whose access point it is: off, back to ofono's, on. No more.
Connman.on = True; before = switched()
d3 = Devices(); phone.want['apn'] = phone2.want['apn'] = False; phone3 = part.Phone(d3); wait(.4)
tell(phone3, True, None); expect('on from the start: cleared once', 'goose.lte', True, 3)
ok = switched() - before == 1; bad += not ok; print('ok   ofono went off once' if ok else f'BAD  ofono went off {switched() - before} times')

# As after a start: connman finds the mobile part only while the access point is being cleared, and it is on.
d4 = Devices(); phone3.want['apn'] = False; Connman.hide = True; phone4 = part.Phone(d4); wait(.4)
tell(phone4, True, None); wait(.4); Connman.hide = False
added = dbus.lowlevel.SignalMessage('/', 'net.connman.Manager', 'TechnologyAdded'); added.append(dbus.ObjectPath('/cellular'), {'Type': 'cellular', 'Powered': dbus.Boolean(True)}, signature='oa{sv}'); bus.send_message(added)
expect('connman comes later: cleared, and on again', 'goose.lte', True, 4)

# A new card's connection: it has to be connected once, then connman does it.
part.GLib.timeout_add_seconds, seconds = (lambda s, f, *a: GLib.timeout_add(int(s * 10), f, *a)), part.GLib.timeout_add_seconds
Service.there = True; phone4.want['apn'] = False; d5 = Devices(); d5.kept = d4.kept; phone5 = part.Phone(d5); wait(.4); tell(phone5, True, None); wait(1.2)
ok = (Service.state, Service.tries, Service.auto) == ('ready', 2, True); bad += not ok; print('ok   a new card connects by itself, also after a failure' if ok else f'BAD  {Service.state} {Service.tries} {Service.auto}')
part.GLib.timeout_add_seconds = seconds

# The tray: only with one that is closed, and no card known.
part.glob.glob = lambda p: ['/x/name']; tray = {'/x/name': 'soc:sim_detect', '/x/state': 'MECHANICAL=1'}; Devices.read = lambda self, f, other='': tray.get(f, other)
power = []; phone.card_power = lambda on: power.append(on); part.GLib.timeout_add_seconds = lambda s, f, *a: GLib.timeout_add(int(s * 50), f, *a)
event = b'change@/x\0SUBSYSTEM=extcon\0DEVPATH=/devices/soc:sim_detect/extcon/extcon5\0'
def pulled(what, want):
    global bad
    phone.tray(event); phone.tray(event); wait(.6); ok = power == want; bad += not ok; print('ok  ' if ok else 'BAD ', what, '' if ok else power); power.clear()
pulled('a card is there already: nothing', [])
phone.p['SimManager']['Present'] = False; pulled('the tray goes in, no card known: off and on, once', [0, 1])
tray['/x/state'] = 'MECHANICAL=0'; pulled('the tray comes out: nothing', [])
modem.kill(); sys.exit(bool(bad))
