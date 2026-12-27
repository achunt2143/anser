"""The phone as a Wi-Fi network for others. connman does all of it: the network
itself, the addresses for the guests, and the way on through mobile data."""
import subprocess
import dbus
from gi.repository import GLib


class Hotspot:
    def __init__(self, d):
        self.d, self.on, self.guests, self.was_off, self.timer = d, False, 0, False, None
        d.bus.add_signal_receiver(self.changed, 'PropertyChanged', 'net.connman.Technology', 'net.connman', path_keyword='path')
        self.told(); GLib.timeout_add_seconds(1, self.close)

    def close(self):
        """One that an earlier run of this program has left open."""
        if not self.on and self.d.tech: self.d.of(self.d.tech, 'Technology').SetProperty('Tethering', dbus.Boolean(False, variant_level=1), reply_handler=lambda: None, error_handler=lambda e: None)
        return False

    def told(self): self.d.update('hotspot', {'on': self.on, 'guests': self.guests})

    def changed(self, name, value, path=None):
        if name != 'Tethering' or path != self.d.tech or bool(value) == self.on: return
        self.on, self.guests = bool(value), 0; self.told()
        if self.on: self.timer = GLib.timeout_add_seconds(5, self.count)
        elif self.was_off:
            self.was_off = False; self.d.op_wifi_enable({'on': False}, lambda *_: None, self.d.log)

    def count(self):
        if not self.on: return False
        heard = subprocess.run(['iw', 'dev', 'wlan0', 'station', 'dump'], capture_output=True, text=True).stdout
        if (n := heard.count('Station ')) != self.guests: self.guests = n; self.told()
        return True

    def op_hotspot_set(self, a, done, failed):
        d = self.d
        if not d.tech: return failed('NotSupportedError: no Wi-Fi')
        t = d.of(d.tech, 'Technology')
        def set(name, value, then): t.SetProperty(name, (dbus.Boolean if isinstance(value, bool) else dbus.String)(value, variant_level=1), reply_handler=then, error_handler=wrong, timeout=30)
        def wrong(e):
            if e.get_dbus_name().endswith(('AlreadyEnabled', 'AlreadyDisabled')): return done()
            d.log('hotspot:', e); failed(e.get_dbus_name())
        if not a['on']: return set('Tethering', False, done) if self.on else done()
        if not a.get('name') or not 8 <= len(a.get('key') or '') <= 63: return failed('InvalidAccessError')
        def start():
            set('TetheringIdentifier', a['name'], lambda: set('TetheringSecurity', 'wpa2', lambda:
                set('TetheringPassphrase', a['key'], lambda: set('Tethering', True, done))))
        if d.powered: return start()
        self.was_off = True; d.op_wifi_enable({'on': True}, start, failed)


start = Hotspot
