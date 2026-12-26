#!/usr/bin/env python3
"""Makes out/phone/anser-boot.img, the start-up image for slot B.

The kernel and everything else are those of LuneOS's start-up image
(../backup/boot_b.img). Only its script changes: it starts anser.img instead of
rootfs.img, keeps Anser's data apart from LuneOS's, and makes LuneOS the next
system again before it does anything else.
"""
import gzip, os, struct
here = os.path.dirname(os.path.realpath(__file__)); out = os.path.join(here, '../../out/phone')
old = open(os.path.join(here, '../backup/boot_b.img'), 'rb').read(); rd = os.path.join(here, '../backup/rd')
magic, ksize, kaddr, rsize, raddr, ssize = struct.unpack_from('<8s5I', old, 0); page, = struct.unpack_from('<I', old, 36)
assert magic == b'ANDROID!' and ssize == 0 and page == 4096
up = lambda n: (n + page - 1) // page * page
kernel = old[page:page + ksize]; ramdisk = old[page + up(ksize):page + up(ksize) + rsize]

def edit(name, changes):
    s = open(os.path.join(rd, name)).read()
    for a, b in changes:
        assert s.count(a) == 1, (name, s.count(a), a)
        s = s.replace(a, b)
    return s.encode()

WAY_BACK = '''
# Anser runs from slot B, and only for one start: LuneOS in slot A is made the
# next system before anything else can go wrong.
anser_way_back() {
    grep -q 'androidboot\\.slot_suffix=_b' /proc/cmdline || return 0
    if /usr/bin/anser-slot a > /dev/kmsg 2>&1; then
        tell_kmsg "anser: LuneOS is the next system again"
    else
        tell_kmsg "anser: could not make LuneOS the next system"
    fi
}
anser_way_back
'''
files = {
    'distro.conf': (0o644, edit('distro.conf', [('distro_name="luneos"', 'distro_name="anser"')])),
    'halium-boot.sh': (0o644, edit('halium-boot.sh', [
        ('if [ -e /tmpmnt/rootfs.img ]; then\n\t\timagefile=/tmpmnt/rootfs.img', 'if [ -e /tmpmnt/anser.img ]; then\n\t\timagefile=/tmpmnt/anser.img'),
        ('mkdir -p /tmpmnt/android-data', 'mkdir -p /tmpmnt/anser-android'),
        ('mount -o bind /tmpmnt/android-data', 'mount -o bind /tmpmnt/anser-android'),
        ('mkdir -p ${rootmnt}/userdata/android-data', 'mkdir -p ${rootmnt}/userdata/anser-android'),
        ('mount -o bind ${rootmnt}/userdata/android-data', 'mount -o bind ${rootmnt}/userdata/anser-android'),
        ('set_halium_version_properties ${rootmnt} ${rootmnt}/userdata/android-data', 'set_halium_version_properties ${rootmnt} ${rootmnt}/userdata/anser-android'),
        ('if [ ! -d ${real_userdata}/cache ]; then\n\t\t\tmkdir ${real_userdata}/cache', 'if [ ! -d ${real_userdata}/anser-cache ]; then\n\t\t\tmkdir ${real_userdata}/anser-cache'),
        ('mount -o bind ${real_userdata}/cache ', 'mount -o bind ${real_userdata}/anser-cache '),
        ('elif [ -e /tmpmnt/ubuntu.img ]; then', 'elif false; then'), ('elif [ -d /tmpmnt/halium-rootfs ]; then', 'elif false; then')])),
    'init': (0o755, edit('init', [
        ('../../../userdata/luneos-data/luneos-lxc-android', '../../../userdata/anser-data/luneos-lxc-android'),
        ('\ncreate_partition_links\n', '\ncreate_partition_links\n' + WAY_BACK)])),
    'usr/bin/anser-slot': (0o755, open(os.path.join(here, 'work/anser-slot'), 'rb').read()),
}
assert files['usr/bin/anser-slot'][1][:4] == b'\x7fELF'
for left in (b'luneos-data', b'/android-data', b'rootfs.img ]'):
    for n, (_, d) in files.items():
        code = b'\n'.join(l for l in d.split(b'\n') if not l.lstrip().startswith(b'#'))
        assert left not in code or left == b'rootfs.img ]', (n, left)

def cpio(items):
    """A "newc" archive owned by root. The kernel unpacks it over the first."""
    o = b''
    for i, (n, (mode, d)) in enumerate(items + [('TRAILER!!!', (0, b''))]):
        name = n.encode() + b'\0'; h = [900000 + i, (0o100000 | mode) if mode else 0, 0, 0, 1, 0, len(d), 0, 0, 0, 0, len(name), 0]
        o += b'070701' + b''.join(b'%08X' % v for v in h) + name; o += b'\0' * (-len(o) % 4) + d; o += b'\0' * (-len(o) % 4)
    return o

ramdisk += b'\0' * (-len(ramdisk) % 4) + gzip.compress(cpio(list(files.items())), 9, mtime=0)
head = bytearray(old[:page]); struct.pack_into('<I', head, 16, len(ramdisk))
img = bytes(head) + kernel + b'\0' * (up(ksize) - ksize) + ramdisk + b'\0' * (up(len(ramdisk)) - len(ramdisk))
assert len(img) < 64 << 20
open(os.path.join(out, 'anser-boot.img'), 'wb').write(img); open(os.path.join(here, 'work/ramdisk'), 'wb').write(ramdisk)
open(os.path.join(here, 'work/init'), 'wb').write(files['init'][1]); open(os.path.join(here, 'work/halium-boot.sh'), 'wb').write(files['halium-boot.sh'][1])
print(f'{len(img) >> 20} MB; start-up files {rsize} -> {len(ramdisk)} bytes')
