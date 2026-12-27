"""How the phone is held, how light it is, and whether something is close to
the screen. The program anser-sensors reads Android's drivers; it only runs,
and a sensor is only on, while a page has asked for it."""
import os, subprocess
from gi.repository import GLib

PROGRAM = os.path.join(os.path.dirname(os.path.realpath(__file__)), '..', 'anser-sensors')
KINDS = ('turn', 'motion', 'light', 'near')


class Sensors:
    def __init__(self, d):
        self.d, self.used, self.program, self.rest = d, set(), None, b''
        if not os.access(PROGRAM, os.X_OK): return
        d.update('sensors', list(KINDS))  # there; their values come while they are on

    def op_sensors_use(self, a, done, failed):
        kind = str(a['kind'])
        if kind not in KINDS or 'sensors' not in self.d.state: return failed('NotSupportedError: no such sensor')
        if a['on'] == (kind in self.used): return done()
        (self.used.add if a['on'] else self.used.discard)(kind)
        if a['on'] and not self.program: self.begin()
        elif self.program: self.say(kind)
        if not a['on']: self.d.update(kind, None) if kind != 'motion' else None
        if not self.used: GLib.timeout_add_seconds(20, self.end)
        done()

    def say(self, kind):
        try: self.program.stdin.write(f'{kind} {"on" if kind in self.used else "off"}\n'.encode()); self.program.stdin.flush()
        except OSError: pass

    def begin(self):
        self.program = p = subprocess.Popen([PROGRAM], stdin=subprocess.PIPE, stdout=subprocess.PIPE); self.rest = b''
        os.set_blocking(p.stdout.fileno(), False)
        for kind in self.used: self.say(kind)
        GLib.io_add_watch(p.stdout.fileno(), GLib.IO_IN | GLib.IO_HUP, self.heard, p)

    def end(self):
        if self.program and not self.used: self.program.stdin.close()  # it ends by itself
        return False

    def heard(self, fd, why, p):
        try: data = os.read(fd, 8192)
        except BlockingIOError: return True
        except OSError: data = b''
        if not data:
            code = p.wait()
            if self.program is p:
                self.program = None
                if self.used: self.d.log('sensors ended:', code); GLib.timeout_add_seconds(3, lambda: self.used and not self.program and self.begin() and False)
            return False
        *lines, self.rest = (self.rest + data).split(b'\n')
        for line in lines:
            kind, *values = line.decode('ascii', 'replace').split()
            if kind not in self.used: continue
            if kind == 'motion': self.d.tell({'event': 'motion', 'x': float(values[0]), 'y': float(values[1]), 'z': float(values[2])})
            elif kind == 'near': self.d.update('near', values[0] == '1')
            else: self.d.update(kind, int(values[0]))
        return True


start = Sensors
