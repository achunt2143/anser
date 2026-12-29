#!/bin/bash
# Put Anser together for a phone that runs LuneOS: out/phone/anser, to be
# copied to /userdata/anser. Needs build-engine.sh and build-daemon.sh first.
set -e
A="$(readlink -f "$HOME/anser")"; HERE="$A/phone"; TO=/userdata/anser
R="$(readlink -f "${ANSER_RHEA:-$A/rhea}")"  # another folder with Rhea and its apps
S="$HOME/.mozbuild/sysroot-trixie-aarch64/usr"; L="$HOME/.mozbuild/clang/bin"
E="$A/src/gecko-esr153/obj-anser-arm64/dist/bin"; D="$A/src/api-daemon"
K="$A/out/phone/anser"; rm -rf "$A/out/phone/anser" "$A/out/phone/complete"; mkdir -p "$K"/{engine,lib,run/daemon,share}

# The engine, without what only the build and its tests need.
rsync -aL --exclude='/gtest*' --exclude='/_tests' --exclude='*.a' --exclude='/js' --exclude='/xpcshell' \
  --exclude='/geckodriver' --exclude='/nsinstall*' --exclude='/webapps' --exclude='*.py' --exclude='/gmp-fake*' \
  --exclude='/certutil' --exclude='/pk12util' --exclude='/pingsender' --exclude='/rapl' --exclude='/*.gtest' \
  "$E/" "$K/engine/"
find "$K/engine" -type f | while read -r f; do if head -c4 "$f" | grep -q ELF; then "$L/llvm-strip" "$f"; fi; done
install -Dm644 -t "$K/engine/fonts" "$R"/skin/fonts/*.ttf

# The background service.
"$L/llvm-strip" -o "$K/run/daemon/api-daemon" "$D/target/aarch64-unknown-linux-gnu/release/api-daemon"
cp -r "$D/prebuilts/http_root" "$K/run/daemon/http_root"
install -Dm644 -t "$K/run/daemon/services/devicecapability" "$D/services/devicecapability/devicecapability.json"

# Libraries that LuneOS does not have (phone-libs.txt: what it has).
python3 - "$S/lib/aarch64-linux-gnu" "$K" "$HERE/luneos-libs.txt" "$L/llvm-readelf" <<'P'
import os, re, shutil, subprocess, sys
libs, kit, have, readelf = sys.argv[1:]
have = set(open(have).read().split()) | set(os.listdir(kit + '/engine'))
have -= {'libcairo.so.2', 'libcairo-gobject.so.2'}  # LuneOS's lack the X11 part that GTK names
need = lambda f: re.findall(r'NEEDED.*\[(.*)\]', subprocess.run([readelf, '-d', f], capture_output=True, text=True).stdout)
todo = need(kit + '/run/daemon/api-daemon')
todo += [n for f in os.listdir(kit + '/engine') if f.endswith('.so') or f in ('anser', 'plugin-container', 'glxtest') for n in need(kit + '/engine/' + f)]
seen = set()
while todo:
    n = todo.pop()
    if n in seen or n in have: continue
    seen.add(n); src = libs + '/' + n
    if not os.path.exists(src): sys.exit('no ' + n)
    shutil.copy(os.path.realpath(src), kit + '/lib/' + n); todo += need(src)
print(len(seen), 'libraries added')
P
mkdir -p "$K/share/glib-2.0/schemas"; cp "$S"/share/glib-2.0/schemas/org.gtk.Settings.*.xml "$K/share/glib-2.0/schemas/"
glib-compile-schemas "$K/share/glib-2.0/schemas"

# Rhea, with the phone's paths.
node "$R/build/pack.mjs" "$K/run/profile" | sed "s|$K|out/phone/anser|"
grep -rlF "$K" "$K/run" --include='*.toml' --include='*.js' --include='*.json' | xargs -r sed -i "s|$K|$TO|g"
sed -i "s|\"[^\"]*/prebuilts/http_root\"|\"$TO/run/daemon/http_root\"|" "$K/run/daemon.toml"
cat "$HERE/phone.js" >> "$K/run/profile/user.js"
# A window on a computer stays on; a phone's screen goes off, and then the phone sleeps.
sed -i 's/"screen.timeout":0/"screen.timeout":60/; s/"deviceinfo.product_model":""/"deviceinfo.product_model":"Xperia XA2"/; s/"deviceinfo.product_manufacturer":""/"deviceinfo.product_manufacturer":"Sony"/' "$K/run/profile/rhea/settings-default.json"
cp "$HERE/anser.sh" "$K/anser.sh"; chmod +x "$K/anser.sh"
[ ! -e "$HERE/image/work/anser-slot" ] || cp "$HERE/image/work/anser-slot" "$K/anser-slot"
! grep -rnF -e "$HOME" -e "$A" "$K/run/daemon.toml" "$K/run/profile/user.js" || { echo "a path of this computer is left"; exit 1; }
touch "$A/out/phone/complete"; du -sh "$K" | cut -f1
