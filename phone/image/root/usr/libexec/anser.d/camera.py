"""Photos in full size, flash, focus and zoom: hands wishes for a camera on to
the program that runs it (anser-camera), which is there while it is in use."""
import json, os, socket, time

PHOTOS = '/run/anser/photos'


class Camera:
    def __init__(self, d):
        self.d, self.lines, self.number = d, {}, 0
        if os.path.exists('/run/anser/cameras') or os.path.exists('/dev/hwbinder'): d.update('camera', True)
        os.makedirs(PHOTOS, 0o700, exist_ok=True); os.chown(PHOTOS, 5599, 5599)
        for old in os.listdir(PHOTOS): os.unlink(f'{PHOTOS}/{old}')

    def line(self, camera):
        """The connection to the program of this camera."""
        from gi.repository import GLib
        if camera in self.lines: return self.lines[camera]
        s = socket.socket(socket.AF_UNIX); s.settimeout(2)
        try: s.connect(f'/run/anser/camera-{camera}.ctl')
        except OSError: s.close(); raise OSError('NotReadyError: this camera is not on') from None
        one = self.lines[camera] = {'socket': s, 'rest': b'', 'asked': {}}

        def heard(fd, condition):
            try: data = s.recv(65536)
            except OSError: data = b''
            if not data:
                self.lines.pop(camera, None); s.close()
                for done, failed in one['asked'].values(): failed('AbortError')
                return False
            *lines, one['rest'] = (one['rest'] + data).split(b'\n')
            for l in lines:
                answer = json.loads(l)
                if 'event' in answer: self.d.tell({'event': 'camera', 'what': answer['event'], 'camera': camera}); continue
                done, failed = one['asked'].pop(answer.pop('id'), (None, None))
                if done: failed(answer['error']) if answer.get('error') else done(answer)
            return True
        GLib.io_add_watch(s.fileno(), GLib.IO_IN | GLib.IO_HUP, heard); return one

    def ask(self, a, done, failed, **wish):
        from gi.repository import GLib
        camera, tries = int(a['camera']), [15]
        def go():
            try: one = self.line(camera)
            except OSError as e:
                tries[0] -= 1  # it may still be starting
                if tries[0]: return True
                failed(str(e)); return False
            self.number += 1; one['asked'][self.number] = done, failed
            one['socket'].sendall(json.dumps({'id': self.number, **wish}).encode() + b'\n'); return False
        if go(): GLib.timeout_add(200, go)

    def op_camera_about(self, a, done, failed): self.ask(a, done, failed, do='about')

    def op_camera_set(self, a, done, failed): self.ask(a, done, failed, do='set', modes=dict(a['modes']))

    def op_camera_focus(self, a, done, failed): self.ask(a, done, failed, do='focus', areas=[[max(0, min(1000, int(n))) for n in area[:4]] for area in a.get('areas') or []])

    def op_camera_photo(self, a, done, failed):
        path = f'{PHOTOS}/{time.time_ns()}.jpg'
        def saved(answer): os.chown(path, 5599, 5599); done(answer)
        self.ask(a, saved, failed, do='photo', file=path, width=a.get('width'), height=a.get('height'), turn=a.get('turn'))


def start(d): return Camera(d)
