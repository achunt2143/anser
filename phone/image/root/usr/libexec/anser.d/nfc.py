"""Tags with NFC, through nfcd. It runs only while the user wants NFC, and looks
for tags only while the phone is in use."""
import base64, glob, subprocess
import dbus
from gi.repository import GLib

NAME = 'org.sailfishos.nfc.'


class Nfc:
    def __init__(self, d):
        self.d, self.on, self.tags = d, False, []
        if not glob.glob('/dev/*-nci'): return
        d.bus.add_signal_receiver(self.changed, 'TagsChanged', NAME + 'Adapter', path_keyword='path')
        d.update('nfc', {'on': False})

    def service(self, what, then, failed):
        """systemctl, without keeping the others waiting."""
        try: p = subprocess.Popen(['systemctl', what, 'nfcd'], stdin=subprocess.DEVNULL)
        except OSError as e: return failed(str(e))
        GLib.child_watch_add(GLib.PRIORITY_DEFAULT, p.pid, lambda _pid, status: failed(f'nfcd: {status}') if status else then())

    def look(self, on, done, failed, again=10):
        """Its name appears a moment after the service has started."""
        def wrong(e):
            if again and 'ServiceUnknown' in e.get_dbus_name(): GLib.timeout_add(300, lambda: self.look(on, done, failed, again - 1) and False)
            else: self.d.log('nfc:', e); failed(e.get_dbus_name())
        try: o = self.d.bus.get_object(NAME + 'settings', '/', introspect=False)
        except dbus.DBusException as e: return wrong(e)
        o.SetEnabled(on, dbus_interface=NAME + 'Settings', reply_handler=done, error_handler=wrong)

    def op_nfc_power(self, a, done, failed):
        if 'nfc' not in self.d.state: return failed('NotSupportedError: no NFC')
        def ready(*_): self.on = bool(a['on']); self.d.update('nfc', {'on': self.on}); done()
        if a['on']: self.service('start', lambda: self.look(True, ready, failed), failed)
        else: self.tags = []; self.service('stop', ready, failed)

    def op_nfc_poll(self, a, done, failed):
        if not self.on: return failed('InvalidStateError')
        self.look(bool(a['on']), done, failed)

    def changed(self, tags, path=None):
        tags, old = [str(t) for t in tags], self.tags
        self.tags = tags
        for t in tags:
            if t not in old: self.read(t)
        if old and not tags: self.d.tell({'event': 'nfc', 'what': 'lost'})

    def read(self, tag):
        def get(path, face, what): return self.d.bus.get_object(NAME + 'daemon', path, introspect=False).get_dbus_method(what, NAME + face)()
        records = []
        try:
            for r in get(tag, 'Tag', 'GetNdefRecords'):
                part = lambda what: base64.b64encode(bytes(get(r, 'NDEF', what))).decode()
                records.append({'tnf': int(get(r, 'NDEF', 'GetTypeNameFormat')), 'type': part('GetType'), 'id': part('GetId'), 'payload': part('GetPayload')})
        except dbus.DBusException as e: self.d.log('nfc:', e)
        self.d.tell({'event': 'nfc', 'what': 'found', 'records': records})


start = Nfc
