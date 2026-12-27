#!/usr/bin/env python3
"""Runs on the phone, as root. Ends every service of Anser once, as a crash would,
and says how long it takes until it runs again. In the end, what was on has to be on
again: Wi-Fi once came back switched off. crashes.py [service ...]"""
import json, os, signal, socket, subprocess, sys, time

ALL = 'anser-memory anser-devices connman wpa-supplicant bluetooth pulseaudio ofono anser-daemon anser anser-screen'.split()
def show(unit, what): return subprocess.run(['systemctl', 'show', unit, '-p', what, '--value'], capture_output=True, text=True).stdout.strip()

def state():
    try:
        s = socket.socket(socket.AF_UNIX); s.settimeout(5); s.connect('/run/anser/devices.sock'); d = json.loads(s.makefile().readline())['state']
        return {'Wi-Fi': (d['wifi']['enabled'], d['wifi']['status']), 'Bluetooth': d.get('bluetooth', {}).get('state'), 'modem': d.get('modem', {}).get('radio')}
    except (OSError, ValueError, KeyError): return None

bad, before = 0, state()
for unit in sys.argv[1:] or ALL:
    pid = int(show(unit, 'MainPID') or 0)
    if not pid: print(f'{unit:15} does not run'); bad += 1; continue
    os.kill(pid, signal.SIGKILL); start = time.monotonic(); again = False
    while time.monotonic() - start < 15 and not again:
        time.sleep(0.2); now = int(show(unit, 'MainPID') or 0); again = now not in (0, pid) and show(unit, 'ActiveState') == 'active'
    print(f'{unit:15} ' + (f'back after {time.monotonic() - start:.1f} s' if again else 'DOES NOT COME BACK: ' + show(unit, 'ActiveState')), flush=True); bad += not again
    time.sleep(1)
# As before means for ten seconds on end: right after a crash the old state still shows.
start = same = time.monotonic()
while time.monotonic() - same < 10 and time.monotonic() - start < 60:
    time.sleep(0.5); now = state()
    if now != before: same = time.monotonic()
print('all as before' if now == before else f'NOT AS BEFORE: {before} -> {now}', f'after {same - start:.0f} s')
sys.exit(bad > 0 or now != before)
