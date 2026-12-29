"""Photos in full size, videos on the video chip, flash, focus and zoom: hands
wishes for a camera on to the program that runs it (anser-camera), which is
there while it is in use."""
import json, os, re, socket, time

PHOTOS = '/run/anser/photos'
SDCARD = '/userdata/anser/run/profile/rhea/sdcard'
USER, GROUP = 5599, 505


def video_files(name, root=SDCARD):
    """Turns a storage path into (final, temporary) inside the phone's sdcard."""
    parts = [p for p in re.sub(r'^/?sdcard/', '', str(name or '')).split('/') if p]
    if (not parts or any(p in ('.', '..') or p.startswith('.') or '\x00' in p or '/' in p for p in parts)
            or not re.search(r'\.mp4$', parts[-1], re.I)):
        raise ValueError('TypeMismatchError: not a video path')
    base = os.path.realpath(root)
    folder = base
    os.makedirs(base, 0o775, exist_ok=True)
    for part in parts[:-1]:
        folder = os.path.join(folder, part)
        if os.path.islink(folder): raise ValueError('TypeMismatchError: link in path')
        if not os.path.isdir(folder):
            os.mkdir(folder, 0o775)
            if os.geteuid() == 0: os.chown(folder, USER, GROUP)
    if os.path.commonpath([base, os.path.realpath(folder)]) != base:
        raise ValueError('TypeMismatchError: outside storage')
    leaf = parts[-1]
    final = os.path.join(folder, leaf)
    if os.path.exists(final): raise FileExistsError('NoModificationAllowedError')
    return final, os.path.join(folder, f'.{leaf}.{time.time_ns()}.part')


class Camera:
    def __init__(self, d):
        self.d, self.lines, self.number = d, {}, 0
        if os.path.exists('/run/anser/cameras') or os.path.exists('/dev/hwbinder'): d.update('camera', True)
        os.makedirs(PHOTOS, 0o700, exist_ok=True)
        if os.geteuid() == 0: os.chown(PHOTOS, USER, USER)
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
                if 'event' in answer:
                    what = answer.pop('event')
                    answer.pop('file', None); answer.pop('message', None)
                    self.d.tell({**answer, 'event': 'camera', 'what': what, 'camera': camera}); continue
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
        def saved(answer):
            if os.geteuid() == 0: os.chown(path, USER, USER)
            done(answer)
        self.ask(a, saved, failed, do='photo', file=path, width=a.get('width'), height=a.get('height'), turn=a.get('turn'))

    def op_camera_record(self, a, done, failed):
        final, part = video_files(a.get('path'))
        self.ask(a, done, failed, do='record', file=final, part=part,
                 width=a.get('width'), height=a.get('height'), rate=a.get('rate'),
                 bits=a.get('bitsPerSecond'), turn=a.get('turn'), bytes=a.get('bytes'))

    def op_camera_stop(self, a, done, failed):
        def stopped(answer): answer.pop('file', None); done(answer)
        self.ask(a, stopped, failed, do='stop')


def start(d): return Camera(d)
