#!/usr/bin/env python3
"""Runs on the phone, as root: memory.py [MB, 3000]. Fills memory step by step and
prints which apps the phone closes for it, and how long a small command takes
meanwhile: the phone must stay usable. The filler is marked like an app in the
background and is itself among those that are closed. With AS=0 it is not Anser's,
so the apps have to go."""
import glob, os, subprocess, sys, time

def one(file, other=''):
    try:
        with open(file) as f: return f.read().strip()
    except OSError: return other

def marked():
    """The processes the engine has marked, by number."""
    found = {}
    for f in glob.glob('/proc/[0-9]*/oom_score_adj'):
        mark, pid = one(f), f.split('/')[2]
        if mark in ('100', '133', '167', '200', '233'): found[pid] = (mark, one(f'/proc/{pid}/comm'))
    return found

def free():
    m = dict(l.split(':') for l in one('/proc/meminfo').splitlines())
    return [int(m[k].split()[0]) // 1024 for k in ('MemFree', 'MemAvailable', 'SwapFree')]

if len(sys.argv) > 2:  # the filler: memory that zram cannot make small
    held = []
    while len(held) * 20 < int(sys.argv[2]): held.append(os.urandom(20 << 20)); print(len(held) * 20, flush=True); time.sleep(0.05)
    time.sleep(4); sys.exit()

want = sys.argv[1] if len(sys.argv) > 1 else '3000'
before, start, slowest = marked(), time.monotonic(), 0
print('before: free, usable, swap', free(), 'apps', sorted(before.values()))
f = subprocess.Popen([sys.executable, __file__, 'fill', want], stdout=subprocess.PIPE, user=int(os.environ.get('AS', '5599')))
with open(f'/proc/{f.pid}/oom_score_adj', 'w') as g: g.write(os.environ.get('MARK', '167'))
os.set_blocking(f.stdout.fileno(), False); got = '0'; gone = set()
while f.poll() is None and time.monotonic() - start < 50:
    t = time.monotonic(); subprocess.run(['/bin/ls', '/usr/bin'], stdout=subprocess.DEVNULL); slowest = max(slowest, time.monotonic() - t)
    try: got = (os.read(f.stdout.fileno(), 65536).decode().split() or [got])[-1]
    except BlockingIOError: pass
    for pid in set(before) - gone:
        if not os.path.exists('/proc/' + pid): gone.add(pid); print(f'{time.monotonic() - start:5.1f} s, {got} MB: closed', before[pid], 'free', free())
    time.sleep(0.2)
f.kill() if f.poll() is None else None
print(f'filler: {got} MB, ended with {f.wait()}; slowest small command {slowest:.2f} s; closed {len(gone)} of {len(before)}; now', free())
