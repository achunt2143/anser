#!/usr/bin/env python3
"""Tries anser-slot on copies of the phone's partition table, in files."""
import os, struct, subprocess, sys, tempfile, zlib
tool, head, tail = sys.argv[1:4]; N = 61071360 * 512; H = open(head, 'rb').read(); T = open(tail, 'rb').read(); bad = 0
def ok(what, good):
    global bad; bad += not good; print('ok  ' if good else 'BAD ', what)
def disk(h=H, t=T):
    f = tempfile.NamedTemporaryFile(delete=False, dir=os.path.dirname(os.path.abspath(head))); f.truncate(N); f.seek(0); f.write(h); f.seek(N - len(t)); f.write(t); f.close(); return f.name
def run(f, *a):
    r = subprocess.run([tool, *a, f] if a else [tool, '', f], capture_output=True, text=True); return r.returncode, (r.stdout + r.stderr).strip()
def both(f):
    with open(f, 'rb') as d: h = d.read(len(H)); d.seek(N - len(T)); return h, d.read()
def rows(h):
    d = {}
    for i in range(79):
        e = h[1024 + i * 128:1152 + i * 128]; d[e[56:].decode('utf-16le').rstrip('\0')] = e
    return d
f = disk(); ok('says a', run(f) == (0, 'a')); ok('reading changes nothing', both(f) == (H, T))
ok('a again changes nothing', run(f, 'a') == (0, 'a') and both(f) == (H, T))
ok('sets b', run(f, 'b') == (0, 'b')); h, t = both(f); r, o = rows(h), rows(H)
ok('says b', run(f) == (0, 'b')); ok('boot marks', (r['boot_b'][54], r['boot_a'][54]) == (0x3f, 0x73))
ok('types swapped', all(r[n + '_b'][:16] == o[n + '_a'][:16] and r[n + '_a'][:16] == o[n + '_b'][:16] for n in ('xbl', 'tz', 'boot', 'vendor', 'modem')))
ok('places, names and ids untouched', all(r[n][16:54] == o[n][16:54] and r[n][55:] == o[n][55:] for n in o))
ok('oem, rdimage, xfl, tzxfl untouched', all(r[n + s] == o[n + s] for n in ('oem', 'rdimage', 'xfl', 'tzxfl', 'tzxflattest') for s in ('_a', '_b')))
ok('others untouched', all(r[n] == o[n] for n in o if not n.endswith(('_a', '_b'))))
ok('sgdisk finds no problem', 'No problems found' in subprocess.run(['/usr/sbin/sgdisk', '-v', f], capture_output=True, text=True).stdout)
ok('back to a: the first table, byte for byte', run(f, 'a') == (0, 'a') and both(f) == (H, T)); os.remove(f)
def hurt(what, h=H, t=T):
    f = disk(h, t); c, m = run(f, 'b'); ok(f'{what}: refuses ({m})', c == 1 and both(f) == (h, t)); os.remove(f)
x = bytearray(H); x[1024 + 50 * 128 + 33] ^= 1; hurt('changed entry', bytes(x))
x = bytearray(T); x[-512 + 40] ^= 1; hurt('changed spare header', t=bytes(x))
hurt('no spare table', t=bytes(len(T))); hurt('no table', bytes(len(H)))
# the start-up program has used up some tries
f = disk(); run(f, 'b'); h, t = map(bytearray, both(f)); i = list(rows(bytes(h))).index('boot_b')
def reseal(b, hd, ls):
    b[ls + i * 128 + 54] = 0x2f; n = struct.unpack_from('<I', b, hd + 80)[0]; struct.pack_into('<I', b, hd + 88, zlib.crc32(b[ls:ls + n * 128])); struct.pack_into('<I', b, hd + 16, 0); struct.pack_into('<I', b, hd + 16, zlib.crc32(b[hd:hd + 92]))
base = N // 512 - len(T) // 512; reseal(h, 512, 1024); reseal(t, len(T) - 512, (struct.unpack_from('<Q', t, len(T) - 512 + 72)[0] - base) * 512); os.remove(f)
f = disk(bytes(h), bytes(t)); ok('back to a after used tries: the first table again', run(f, 'a') == (0, 'a') and both(f) == (H, T)); os.remove(f)
sys.exit(bad > 0)
