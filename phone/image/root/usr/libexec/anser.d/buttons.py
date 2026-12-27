"""The button in a headset's cable, and the media keys of Bluetooth headsets
(BlueZ makes an input device for each). The volume keys go their usual way."""
import os, struct
from gi.repository import Gio, GLib

KEYS = {226: 'headset', 164: 'play-pause', 200: 'play', 207: 'play', 201: 'pause', 119: 'pause', 166: 'stop', 128: 'stop',
        163: 'next-track', 165: 'previous-track', 208: 'fast-forward', 168: 'rewind'}
INPUT = '/dev/input'
SIZE = struct.calcsize('qqHHi')


class Buttons:
    def __init__(self, d):
        self.d, self.open = d, set()
        if not os.path.isdir(INPUT): return
        for name in os.listdir(INPUT): self.look(name)
        self.folder = Gio.File.new_for_path(INPUT).monitor_directory(Gio.FileMonitorFlags.NONE, None)
        self.folder.connect('changed', self.changed)

    def changed(self, _monitor, file, _other, what):
        # A new device is ready a moment later.
        if what == Gio.FileMonitorEvent.CREATED: GLib.timeout_add(300, lambda: self.look(file.get_basename()) and False)

    def look(self, name):
        if name in self.open or not name.startswith('event'): return
        about = self.d.read(f'/sys/class/input/{name}/device/name')
        if not about.endswith('Button Jack') and 'AVRCP' not in about: return
        try: fd = os.open(f'{INPUT}/{name}', os.O_RDONLY | os.O_NONBLOCK)
        except OSError: return
        self.open.add(name); GLib.io_add_watch(fd, GLib.IO_IN | GLib.IO_HUP | GLib.IO_ERR, self.heard, name)

    def heard(self, fd, _why, name):
        try: data = os.read(fd, SIZE * 32)
        except BlockingIOError: return True
        except OSError: data = b''
        if not data: self.open.discard(name); os.close(fd); return False
        for i in range(0, len(data), SIZE):
            _s, _u, kind, code, value = struct.unpack_from('qqHHi', data, i)
            if kind == 1 and code in KEYS and value < 2: self.d.tell({'event': 'button', 'name': KEYS[code], 'down': bool(value)})
        return True


start = Buttons
