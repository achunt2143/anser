"""Run on the phone, as root, while Anser's own system is up: do the parts answer?
    adb push phone/tests/parts.py /run/ && adb shell python3 /run/parts.py"""
import json, os, socket, subprocess, time
bad = []
def say(what, ok, more=''): print('ok  ' if ok else 'BAD ', what, more); ok or bad.append(what)
s = socket.socket(socket.AF_UNIX); s.connect('/run/anser/devices.sock'); f = s.makefile('rw'); state = json.loads(f.readline())['state']
def ask(op, **args):
    f.write(json.dumps({'id': 1, 'op': op, 'args': args}) + '\n'); f.flush()
    while (m := json.loads(f.readline())).get('id') != 1: pass
    return m
b, w = state['battery'], state['wifi']
say('battery', 0 <= b['level'] <= 1, f"{b['level']:.0%}, {'charging' if b['charging'] else 'not charging'}")
say('Wi-Fi', bool(w['mac']), f"{'on' if w['enabled'] else 'off'}, {w['status']}")
if w['enabled']: m = ask('wifi.networks'); say('Wi-Fi networks', bool(m.get('value')), f"{len(m.get('value') or [])} in reach")
say('clock', time.time() > 1766700000, time.strftime('%Y-%m-%d %H:%M %Z'))
say('refuses what it does not know', 'error' in ask('system.run') and 'error' in ask('time.zone', zone='../../etc/passwd'))
as_anser = ['setpriv', '--reuid=5599', '--regid=505', '--groups=505,506', '--no-new-privs', '--inh-caps=-all', 'env', 'HOME=/userdata/anser/home', 'PULSE_SERVER=unix:/run/pulse/native']
p = subprocess.run(as_anser + ['pactl', 'info'], capture_output=True, text=True); say('sound, as Anser', 'sink.primary_output' in p.stdout, p.stderr.strip())
cameras = [l.split() for l in open('/run/anser/cameras')]; say('cameras', len(cameras) == 2, ', '.join(c[1] for c in cameras))
for number, side, *_ in cameras:
    c = socket.socket(socket.AF_UNIX); c.connect('/run/anser/camera.sock'); c.sendall(f'{number} 1280 720 30\n'.encode()); c.settimeout(8)
    size, have, t, first, room = 1280 * 720 * 3 // 2, 0, time.time(), 0, bytearray(1 << 20)
    try:
        while time.time() - t < 4 and (n := c.recv_into(room)): have += n; first = first or (time.time() - t if have >= size else 0)
    except TimeoutError: pass
    c.close(); say(side + ' camera', have > 5 * size, f'first picture after {first:.1f} s, {have // size} in 4 s'); time.sleep(1.5)
m = state.get('modem') or {}; say('modem', bool(m), 'no SIM card' if 'absent' in json.dumps(m) or not m.get('sim') else 'with SIM card')
say('Bluetooth', 'bluetooth' in state, state.get('bluetooth', {}).get('state', ''))
say('sensors', bool(state.get('sensors')), ', '.join(state.get('sensors') or []))
g = ask('gps.about').get('value'); say('GPS', state.get('gps') and g is not None, f"looking since {g['seconds']} s, {g['seen']} satellites" if g and g['on'] else 'resting')
say('radio', 'fm' in state); say('fingerprint reader', 'finger' in state, f"{len((state.get('finger') or {}).get('fingers', []))} fingers")
say('NFC', 'nfc' in state, 'on' if state.get('nfc', {}).get('on') else 'off'); say('hotspot', 'hotspot' in state, 'on' if state.get('hotspot', {}).get('on') else 'off')
z = ask('sleep.about').get('value') or {}; say('sleep', bool(state.get('sleep')), f"{z.get('times')} times, {z.get('seconds')} s; now: {z.get('busy') or ('may' if z.get('allowed') else 'screen is on')}")
gone = subprocess.run(['systemctl', '--failed', '--no-legend', '--plain'], capture_output=True, text=True).stdout.split('\n'); say('services', not gone[0], gone[0])
print('all good' if not bad else f'{len(bad)} BAD'); raise SystemExit(bool(bad))
