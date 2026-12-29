#!/usr/bin/env python3
"""Checks hardware video recording in anser-camera and anser.d/camera.py.
  On a computer:  python3 phone/tests/video.py
  On the phone:   adb push phone/tests/video.py /run/ && adb shell python3 /run/video.py"""
import importlib.util, json, os, shutil, signal, socket, struct, subprocess, sys, tempfile, threading, time
import gi
gi.require_version('Gst', '1.0')
from gi.repository import Gst

Gst.init(None)
bad = []


def say(what, ok, more=''):
    print(('ok  ' if ok else 'BAD ') + what + (f' ({more})' if more else ''))
    if not ok: bad.append(what)


def inspect_mp4(path):
    """Returns (video_frames, video_dur, audio_dur, end_diff, width, height, rotation) from a finished MP4."""
    v_pts, a_pts, shape = [], [], [0, 0]
    p = Gst.Pipeline.new()
    src = Gst.ElementFactory.make('filesrc'); src.set_property('location', path)
    demux = Gst.ElementFactory.make('qtdemux')
    p.add(src); p.add(demux); src.link(demux)

    def on_pad(_demux, pad):
        caps = pad.get_current_caps() or pad.query_caps(None)
        if not caps or not caps.get_size(): return
        st = caps.get_structure(0)
        name = st.get_name()
        if not name.startswith(('video/', 'audio/')): return
        if name.startswith('video/'):
            shape[0], shape[1] = st.get_int('width')[1], st.get_int('height')[1]
        store = v_pts if name.startswith('video/') else a_pts
        q = Gst.ElementFactory.make('queue')
        sink = Gst.ElementFactory.make('appsink')
        sink.set_property('sync', False); sink.set_property('emit-signals', True)
        def pull(s, out=store):
            smp = s.emit('pull-sample')
            if smp:
                b = smp.get_buffer()
                dur = b.duration if b.duration != Gst.CLOCK_TIME_NONE else 0
                if b.pts != Gst.CLOCK_TIME_NONE: out.append((b.pts, dur))
            return Gst.FlowReturn.OK
        sink.connect('new-sample', pull)
        p.add(q); p.add(sink); q.link(sink)
        q.sync_state_with_parent(); sink.sync_state_with_parent()
        pad.link(q.get_static_pad('sink'))

    demux.connect('pad-added', on_pad)
    p.set_state(Gst.State.PLAYING)
    p.get_bus().timed_pop_filtered(10 * Gst.SECOND, Gst.MessageType.EOS | Gst.MessageType.ERROR)
    p.set_state(Gst.State.NULL)

    v_dur = ((v_pts[-1][0] + v_pts[-1][1] - v_pts[0][0]) / 1e9) if len(v_pts) > 1 else 0.0
    a_dur = ((a_pts[-1][0] + a_pts[-1][1] - a_pts[0][0]) / 1e9) if len(a_pts) > 1 else 0.0
    v_end = ((v_pts[-1][0] + v_pts[-1][1]) / 1e9) if v_pts else 0.0
    a_end = ((a_pts[-1][0] + a_pts[-1][1]) / 1e9) if a_pts else 0.0
    width, height = shape

    data = open(path, 'rb').read()
    rot = 0
    at = 0
    while (idx := data.find(b'tkhd', at)) >= 0:
        at = idx + 4
        if idx < 4 or idx + 84 > len(data): continue
        ver = data[idx + 4]
        off = idx + 8 + (32 if ver == 1 else 20) + 16
        if off + 44 > len(data): continue
        mat = struct.unpack('>9i', data[off:off + 36])
        tw, th = struct.unpack('>II', data[off + 36:off + 44])
        if tw == 0 and th == 0: continue  # audio track
        abcd = (mat[0] >> 16, mat[1] >> 16, mat[3] >> 16, mat[4] >> 16)
        rot = {(0, 1, -1, 0): 90, (-1, 0, 0, -1): 180, (0, -1, 1, 0): 270}.get(abcd, 0)
        break
    return len(v_pts), v_dur, a_dur, abs(v_end - a_end), width, height, rot


def drain_preview(sock, frame_bytes, counter, stop_flag):
    buf = bytearray(frame_bytes)
    have = 0
    while not stop_flag[0]:
        try: n = sock.recv_into(memoryview(buf)[have:])
        except OSError: break
        if n <= 0: break
        have += n
        if have == frame_bytes:
            counter[0] += 1
            have = 0


def run_computer():
    here = os.path.dirname(os.path.realpath(__file__))
    root = os.path.realpath(os.path.join(here, '..'))
    cam_mod_path = os.path.join(root, 'image/root/usr/libexec/anser.d/camera.py')
    service_path = os.path.join(root, 'image/root/usr/libexec/anser-camera')
    spec = importlib.util.spec_from_file_location('anser_camera_part', cam_mod_path)
    mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod)

    with tempfile.TemporaryDirectory() as tmp:
        sd = os.path.join(tmp, 'sdcard')
        final, part = mod.video_files('DCIM/100MZLLA/VID_0001.mp4', sd)
        open(final, 'wb').close()
        refused = []
        for candidate in ('../../etc/passwd', '../out.mp4', 'DCIM/.hidden.mp4', 'DCIM/clip.webm', '', 'DCIM/100MZLLA/VID_0001.mp4'):
            try: mod.video_files(candidate, sd)
            except (ValueError, FileExistsError): refused.append(candidate)
        os.unlink(final)
        say('refuses unsafe or existing paths', len(refused) == 6, f'{len(refused)}/6 refused')

        ctl_path = os.path.join(tmp, 'camera-0.ctl')
        near, far = socket.socketpair(socket.AF_UNIX, socket.SOCK_STREAM)
        near.sendall(b'0 640 480 30\n')
        proc = subprocess.Popen(
            [sys.executable, service_path],
            stdin=far, stdout=far, stderr=subprocess.PIPE,
            env={**os.environ, 'ANSER_CAMERA_STANDIN': '1', 'ANSER_CAMERA_CONTROL': ctl_path},
        )
        far.close()
        preview_frames, stop_flag = [0], [False]
        reader = threading.Thread(target=drain_preview, args=(near, 640 * 480 * 3 // 2, preview_frames, stop_flag), daemon=True)
        reader.start()

        for _ in range(30):
            if os.path.exists(ctl_path): break
            time.sleep(0.1)
        ctl = socket.socket(socket.AF_UNIX); ctl.connect(ctl_path); ctl_f = ctl.makefile('rw')
        req_id = [0]
        events = []

        def ask(do, **kw):
            req_id[0] += 1
            ctl_f.write(json.dumps({'id': req_id[0], 'do': do, **kw}) + '\n'); ctl_f.flush()
            while True:
                msg = json.loads(ctl_f.readline())
                if 'event' in msg: events.append(msg); continue
                if msg.get('id') == req_id[0]: return msg

        about = ask('about')
        say('stand-in reports video and angle', about.get('video') is True and about.get('angle') == 90)

        # 1. Normal recording with sound and 90-degree turn, while preview continues.
        f1, p1 = mod.video_files('DCIM/100MZLLA/VID_0001.mp4', sd)
        vf0 = preview_frames[0]
        r1 = ask('record', file=f1, part=p1, width=640, height=480, rate=30, bits=1_500_000, turn=90)
        time.sleep(1.6)
        s1 = ask('stop')
        vf_delta = preview_frames[0] - vf0
        frames, v_dur, a_dur, end_diff, w, h, rot = inspect_mp4(f1)
        fps = frames / v_dur if v_dur > 0 else 0
        say('records MP4 with preview, turn and synced sound',
            not r1.get('error') and not s1.get('error') and vf_delta >= 25 and frames >= 35
            and (w, h, rot) == (640, 480, 90) and a_dur > 1.0 and end_diff <= 0.15,
            f'{frames} frames ({fps:.1f} fps), preview={vf_delta}, v={v_dur:.2f}s, a={a_dur:.2f}s, end_diff={end_diff*1000:.0f}ms, rot={rot}')

        # 2. Second recording in the same session, stopped by maxFileSizeBytes.
        f2, p2 = mod.video_files('DCIM/100MZLLA/VID_0002.mp4', sd)
        events.clear()
        ask('record', file=f2, part=p2, width=640, height=480, rate=30, bits=2_500_000, turn=270, bytes=220_000)
        deadline = time.time() + 8
        while time.time() < deadline and not any(e.get('event') == 'recorded' for e in events):
            msg = json.loads(ctl_f.readline())
            if 'event' in msg: events.append(msg)
        size2 = os.path.getsize(f2) if os.path.exists(f2) else 0
        frames2, _, _, _, _, _, rot2 = inspect_mp4(f2) if size2 else (0, 0, 0, 0, 0, 0, 0)
        say('stops at byte limit and keeps a whole file',
            any(e.get('event') == 'limit' for e in events) and 0 < size2 <= 220_000 and frames2 >= 1 and rot2 == 270,
            f'{size2} bytes <= 220000, {frames2} frames, rot={rot2}')

        # 3. Third recording interrupted by preview hangup still finishes cleanly.
        f3, p3 = mod.video_files('DCIM/100MZLLA/VID_0003.mp4', sd)
        ask('record', file=f3, part=p3, width=640, height=480, rate=30, bits=1_500_000, turn=180)
        time.sleep(0.8)
        stop_flag[0] = True
        near.close(); ctl.close()
        proc.wait(timeout=5)
        leftovers = [n for n in os.listdir(os.path.dirname(f3)) if n.endswith('.part')]
        frames3, _, _, _, _, _, rot3 = inspect_mp4(f3) if os.path.exists(f3) else (0, 0, 0, 0, 0, 0, 0)
        say('finishes recording when camera closes', frames3 >= 10 and rot3 == 180 and not leftovers,
            f'{frames3} frames, rot={rot3}, parts={len(leftovers)}')

        # 4. Killed with SIGKILL mid-recording: completed fragments are recovered, broken leftovers removed.
        near2, far2 = socket.socketpair(socket.AF_UNIX, socket.SOCK_STREAM)
        near2.sendall(b'0 640 480 30\n')
        proc2 = subprocess.Popen(
            [sys.executable, service_path],
            stdin=far2, stdout=far2, stderr=subprocess.PIPE,
            env={**os.environ, 'ANSER_CAMERA_STANDIN': '1', 'ANSER_CAMERA_CONTROL': ctl_path},
        )
        far2.close()
        stop_flag2 = [False]
        threading.Thread(target=drain_preview, args=(near2, 640 * 480 * 3 // 2, [0], stop_flag2), daemon=True).start()
        for _ in range(30):
            if os.path.exists(ctl_path): break
            time.sleep(0.1)
        ctl2 = socket.socket(socket.AF_UNIX); ctl2.connect(ctl_path); ctl2_f = ctl2.makefile('rw')
        f4, p4 = mod.video_files('DCIM/100MZLLA/VID_0004.mp4', sd)
        ctl2_f.write(json.dumps({'id': 1, 'do': 'record', 'file': f4, 'part': p4, 'width': 640, 'height': 480, 'rate': 30, 'bits': 1_500_000, 'turn': 90}) + '\n')
        ctl2_f.flush(); ctl2_f.readline()
        time.sleep(2.4)
        # Leave a broken leftover next to it as an empty battery before F5 would have.
        broken = os.path.join(os.path.dirname(f4), '.VID_0005.mp4.123.part')
        with open(broken, 'wb') as bf: bf.write(b'\x00\x00\x00\x18ftypmp42' + b'\x00' * 4000)
        os.kill(proc2.pid, signal.SIGKILL); proc2.wait(timeout=5)
        stop_flag2[0] = True; near2.close(); ctl2.close()
        saved4 = mod.recover_part(p4, f4)
        mod.sweep_parts(sd)
        left4 = [n for n in os.listdir(os.path.dirname(f4)) if n.endswith('.part')]
        frames4, vd4, ad4, _, _, _, rot4 = inspect_mp4(f4) if saved4 else (0, 0, 0, 0, 0, 0, 0)
        say('recovers whole fragments after SIGKILL and sweeps broken parts',
            saved4 and frames4 >= 25 and ad4 > 0.8 and rot4 == 90 and not left4 and not os.path.exists(broken),
            f'{frames4} frames ({vd4:.2f}s), rot={rot4}, leftovers={len(left4)}')


def run_phone():
    dev = socket.socket(socket.AF_UNIX); dev.connect('/run/anser/devices.sock'); dev_f = dev.makefile('rw')
    dev_f.readline()  # initial state
    req_id = [0]
    events = []

    def ask(op, **args):
        req_id[0] += 1
        dev_f.write(json.dumps({'id': req_id[0], 'op': op, 'args': args}) + '\n'); dev_f.flush()
        while True:
            msg = json.loads(dev_f.readline())
            if msg.get('event') == 'camera': events.append(msg); continue
            if msg.get('id') == req_id[0]: return msg

    say('refuses unsafe video paths',
        'error' in ask('camera.record', camera=0, path='../../etc/passwd')
        and 'error' in ask('camera.record', camera=0, path='DCIM/bad.webm'))

    cam = socket.socket(socket.AF_UNIX); cam.connect('/run/anser/camera.sock')
    cam.sendall(b'0 1920 1080 30\n')
    preview_frames, stop_flag = [0], [False]
    reader = threading.Thread(target=drain_preview, args=(cam, 1920 * 1080 * 3 // 2, preview_frames, stop_flag), daemon=True)
    reader.start()

    # Wait until the first preview frame arrives so the camera is warm.
    deadline = time.time() + 6
    while time.time() < deadline and preview_frames[0] == 0:
        time.sleep(0.05)

    about = ask('camera.about', camera=0).get('value') or {}
    say('camera service reports video chip', about.get('video') is True, f"angle={about.get('angle')}")

    folder = '/userdata/anser/run/profile/rhea/sdcard/DCIM/999TEST'
    rel1 = 'DCIM/999TEST/VID_9998.mp4'
    rel2 = 'DCIM/999TEST/VID_9999.mp4'
    rel3 = 'DCIM/999TEST/VID_9997.mp4'
    full1 = '/userdata/anser/run/profile/rhea/' + 'sdcard/' + rel1
    full2 = '/userdata/anser/run/profile/rhea/' + 'sdcard/' + rel2
    full3 = '/userdata/anser/run/profile/rhea/' + 'sdcard/' + rel3
    for f in (full1, full2, full3):
        if os.path.exists(f): os.unlink(f)

    try:
        vf0 = preview_frames[0]
        t0 = time.monotonic()
        r1 = ask('camera.record', camera=0, path=rel1, width=1920, height=1080, rate=30, bitsPerSecond=10_000_000, turn=90)
        time.sleep(4.0)
        s1 = ask('camera.stop', camera=0)
        dt = time.monotonic() - t0
        vf_fps = (preview_frames[0] - vf0) / dt

        frames, v_dur, a_dur, end_diff, w, h, rot = inspect_mp4(full1)
        fps = (frames - 1) / v_dur if v_dur > 0 and frames > 1 else 0
        st = os.stat(full1)
        say('1080p recording >= 25 fps with synced sound',
            'error' not in r1 and 'error' not in s1 and fps >= 25.0 and vf_fps >= 25.0
            and (w, h, rot) == (1920, 1080, 90) and a_dur >= 3.5 and end_diff <= 0.15
            and (st.st_uid, st.st_gid) == (5599, 505),
            f'{frames} frames in {v_dur:.2f}s = {fps:.2f} fps, preview={vf_fps:.1f} fps, a={a_dur:.2f}s, end_diff={end_diff*1000:.0f}ms')

        events.clear()
        r2 = ask('camera.record', camera=0, path=rel2, width=1920, height=1080, rate=30, bitsPerSecond=10_000_000, turn=90, bytes=1_200_000)
        dev.settimeout(8)
        while not any(e.get('what') == 'recorded' for e in events):
            msg = json.loads(dev_f.readline())
            if msg.get('event') == 'camera': events.append(msg)
        size2 = os.path.getsize(full2)
        frames2, _, _, _, _, _, _ = inspect_mp4(full2)
        say('1080p byte limit stops cleanly',
            'error' not in r2 and any(e.get('what') == 'limit' for e in events) and 0 < size2 <= 1_200_000 and frames2 >= 5,
            f'{size2} bytes <= 1200000, {frames2} frames')

        events.clear()
        r3 = ask('camera.record', camera=0, path=rel3, width=1920, height=1080, rate=30, bitsPerSecond=10_000_000, turn=90)
        time.sleep(2.6)
        subprocess.run(['systemctl', 'kill', '-s', 'KILL', 'anser-camera@*'], check=True)
        while not any(e.get('what') == 'closed' for e in events):
            msg = json.loads(dev_f.readline())
            if msg.get('event') == 'camera': events.append(msg)
        left3 = [n for n in os.listdir(folder) if n.endswith('.part')] if os.path.isdir(folder) else []
        frames3, vd3, ad3, _, w3, h3, rot3 = inspect_mp4(full3) if os.path.exists(full3) else (0, 0, 0, 0, 0, 0, 0)
        st3 = os.stat(full3) if os.path.exists(full3) else None
        rec_ev = next((e for e in events if e.get('what') == 'recorded'), {})
        say('recovers whole fragments after SIGKILL with no .part left',
            'error' not in r3 and rec_ev.get('cut') is True and not rec_ev.get('failed')
            and not left3 and st3 is not None and (st3.st_uid, st3.st_gid) == (5599, 505)
            and frames3 >= 30 and ad3 >= 0.8 and (w3, h3, rot3) == (1920, 1080, 90),
            f'{frames3} frames in {vd3:.2f}s, a={ad3:.2f}s, leftovers={len(left3)}')
    finally:
        stop_flag[0] = True
        cam.close(); dev.close()
        for f in (full1, full2, full3):
            if os.path.exists(f): os.unlink(f)
        if os.path.isdir(folder) and not os.listdir(folder): os.rmdir(folder)


if __name__ == '__main__':
    run_phone() if os.path.exists('/run/anser/devices.sock') else run_computer()
    print('all good' if not bad else f'{len(bad)} BAD')
    raise SystemExit(bool(bad))
