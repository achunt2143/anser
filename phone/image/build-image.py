#!/usr/bin/env python3
"""Makes out/phone/anser.img, the system file of Anser's own system.

LuneOS's base system from work/base.tar (pull-base.sh), without its interface
and services, plus the files in root/. Needs no administrator rights: the
files' owners go from archive to archive and from there into the image.
"""
import io, os, re, subprocess, sys, tarfile, tempfile
here = os.path.dirname(os.path.realpath(__file__)); out = os.path.join(here, '../../out/phone')
SYS = 'etc/systemd/system/'; LIB = 'usr/lib/systemd/system/'
# LuneOS's own services that Anser's system keeps, out of those it turns on.
KEEP = {SYS + x for x in '''basic.target.requires/android-system.service
basic.target.requires/luneos-device-config.service basic.target.wants/android-tools-adbd.service
sysinit.target.wants/systemd-network-generator.service'''.split()}
KEEP_IN = re.compile(SYS + r'(local-fs\.target|systemd-[a-z-]+\.(service|timer)|timers\.target)\.wants/')
DROP = {LIB + 'local-fs.target.wants/' + x for x in
        ('configd.service', 'ls-hubd.service', 'prepare-system-dirs.service', 'surface-manager.service')}
MORE = re.compile(r'usr/sbin/spotify-webos-service|var/lib/waydroid/|usr/lib/node_modules/|usr/share/doc/')
LINKS = {SYS + 'default.target': '/' + LIB + 'anser.target',
         SYS + 'sysinit.target.wants/anser-way-back.service': '/' + LIB + 'anser-way-back.service'}
VERSION = open(os.path.join(here, '../../VERSION')).read().strip()
FILES = {'etc/hostname': 'anser\n',
         'etc/os-release': f'NAME="Anser"\nID=anser\nID_LIKE=luneos\nPRETTY_NAME="Anser {VERSION.replace("-", " ")}"\nVERSION_ID={VERSION}\n'}

PIONEER = 'usr/share/luneos/adaptations/pioneer/deviceinfo'
CHANGED = ('etc/passwd', 'etc/group', 'etc/bluetooth/main.conf', PIONEER)

def changed(n, text):
    # Anser's user, by name: the sound server looks up who is in its group.
    if n == 'etc/passwd': return text + 'anser:x:5599:505:Anser:/userdata/anser/home:/bin/false\n'
    if n == 'etc/group': return re.sub(r'(?m)^(pulse-access:.*)$', r'\1,anser', text)
    # Calls over LTE, through the modem's own service for them. AT&T, for one, has no other network left.
    if n == PIONEER: return text.rstrip('\n') + '\n\ndeviceinfo_binder_ext_plugin="qti"\n'
    # Only Anser switches Bluetooth on. Otherwise it came on after a crash of its service.
    if n == 'etc/bluetooth/main.conf': return re.sub(r'(?m)^AutoEnable=true$', 'AutoEnable=false', text)

def wanted(n):
    if n in LINKS or n in FILES or n in DROP or MORE.match(n): return False
    if re.match(SYS + r'[^/]+\.(wants|requires)/.', n): return n in KEEP or bool(KEEP_IN.match(n))
    return True

root = os.path.join(here, 'root'); own = {}
for d, dirs, files in os.walk(root):
    for f in dirs + files:
        p = os.path.join(d, f); own[os.path.relpath(p, root)] = p
os.makedirs(out, exist_ok=True); tmp = os.path.join(here, 'work/image.tar'); total = count = 0; seen = set()
with tarfile.open(os.path.join(here, 'work/base.tar')) as src, \
     tarfile.open(tmp, 'w', format=tarfile.PAX_FORMAT) as dst:
    def add(name, mode, data=None, link=None, folder=False):
        global total, count
        t = tarfile.TarInfo('./' + name); t.mode = mode; t.mtime = 1766700000
        if folder: t.type = tarfile.DIRTYPE
        elif link: t.type = tarfile.SYMTYPE; t.linkname = link
        else: t.size = len(data)
        dst.addfile(t, io.BytesIO(data) if data is not None else None); total += t.size; count += 1; seen.add(name)
    for m in src:
        n = m.name.removeprefix('./').rstrip('/')
        if n in own and not m.isdir(): continue
        if not wanted(n): continue
        if n in CHANGED:
            add(n, m.mode, changed(n, src.extractfile(m).read().decode()).encode()); continue
        dst.addfile(m, src.extractfile(m) if m.isreg() else None); total += m.size; count += 1; seen.add(n)
    for n in sorted(own):
        p = own[n]
        if os.path.isdir(p):
            if n not in seen: add(n, 0o755, folder=True)
        else: add(n, 0o755 if os.access(p, os.X_OK) else 0o644, open(p, 'rb').read())
    add('usr/bin/anser-slot', 0o755, open(os.path.join(here, 'work/anser-slot'), 'rb').read())
    add('usr/libexec/anser-sensors', 0o755, open(os.path.join(here, 'work/anser-sensors'), 'rb').read())
    add('usr/libexec/anser-memory', 0o755, open(os.path.join(here, 'work/anser-memory'), 'rb').read())
    for n, l in LINKS.items(): add(n, 0o777, link=l)
    for n, s in FILES.items(): add(n, 0o644, s.encode())
size = int(total / 1048576 * 1.06 + count * 0.0045 + 90)
img = os.path.join(out, 'anser.img'); part = img + '.part'
if os.path.exists(part): os.remove(part)
subprocess.run(['mke2fs', '-q', '-t', 'ext4', '-m', '0', '-L', 'anser', '-O', '^metadata_csum_seed,^orphan_file',
                '-E', 'lazy_itable_init=0', '-d', tmp, part, f'{size}M'], check=True)
subprocess.run(['e2fsck', '-fn', part], check=True, stdout=subprocess.DEVNULL)
# The start order must have no circles: systemd would leave out a service.
with tempfile.TemporaryDirectory(dir=os.path.join(here, 'work')) as r:
    subprocess.run(['tar', '-xf', tmp, '-C', r, './etc/systemd', './usr/lib/systemd', './usr/bin/true'], check=True)
    v = subprocess.run(['systemd-analyze', 'verify', '--man=no', '--root=' + r, 'anser.target'], capture_output=True, text=True, env={**os.environ, 'LC_ALL': 'C'})
    if (bad := [l for l in v.stderr.split('\n') if 'cycle' in l]): sys.exit('\n'.join(bad))
os.replace(part, img); os.remove(tmp)
print(f'{count} files, {total // 1048576} MB in an image of {size} MB')
