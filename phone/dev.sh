#!/bin/bash
# Put changes on a phone that runs Anser's own system, and start Anser again
# with remote control (phone port 2828, here 2829):
#   phone/dev.sh [app ...]     builds these apps first; "engine" sends libxul.so
export LC_ALL=C
# The system's part (phone/image/root) lasts until the next restart; it gets
# into the image with build-image.py. DEV= starts without remote control.
set -e; shopt -s nullglob
H="$(cd "$(dirname "$(readlink -f "$0")")/.." && pwd)"  # this checkout
A="$(readlink -f "$HOME/anser")"; K="$A/out/phone/anser"  # the one with the builds
TO=/userdata/anser; T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
R="$(readlink -f "${ANSER_RHEA:-$H/rhea}")"  # another folder with Rhea and its apps
B="$A/src/gecko-esr153/obj-anser-arm64/dist/bin"
for a in "$@"; do [ "$a" = engine ] && { ENGINE=1; continue; }
  [ -d "$R/duyo/apps/$a" ] && { DUYO="$DUYO $a"; continue; }  # written with Duyo
  (cd "$R" && node build/rhea.js "$a") > "$A/logs/rhea-build.log" 2>&1 || { tail -20 "$A/logs/rhea-build.log"; exit 1; }; done
[ -z "$DUYO" ] || node "$R/duyo/build.mjs" $DUYO
node "$R/build/pack.mjs" "$K/run/profile" > /dev/null
grep -rlF "$K" "$K/run" --include='*.toml' --include='*.js' --include='*.json' | xargs -r sed -i "s|$K|$TO|g"
sed -i "s|\"[^\"]*/prebuilts/http_root\"|\"$TO/run/daemon/http_root\"|" "$K/run/daemon.toml"
cat "$H/phone/phone.js" >> "$K/run/profile/user.js"; cp "$H/phone/anser.sh" "$K/anser.sh"; chmod +x "$K/anser.sh"
# A window on a computer stays on; a phone's screen goes off, and then the phone sleeps.
sed -i 's/"screen.timeout":0/"screen.timeout":60/; s/"deviceinfo.product_model":""/"deviceinfo.product_model":"Xperia XA2"/; s/"deviceinfo.product_manufacturer":""/"deviceinfo.product_manufacturer":"Sony"/' "$K/run/profile/rhea/settings-default.json"
# Anser's own scripts in the engine: its build only links to them.
(cd "$B"; find . -type l -lname '*/gecko-esr153/anser/*' -print0 | tar -chf - --null -T -) | tar -xf - -C "$K/engine"
[ -z "$ENGINE" ] || "$HOME/.mozbuild/clang/bin/llvm-strip" -o "$K/engine/libxul.so" "$B/libxul.so"
WHAT="run/profile/webapps run/profile/user.js run/profile/rhea/registry.json run/profile/rhea/settings-default.json anser.sh engine/modules engine/actors engine/chrome/chrome/content/b2g engine/defaults/pref/anser.js ${ENGINE:+engine/libxul.so}"
(cd "$K"; find $WHAT -type f ! -name '.*' -print0 | xargs -0 sha256sum | sort -k2) > "$T/here"
adb shell "cd $TO; find $WHAT -type f -print0 | xargs -0 sha256sum" | tr -d '\r' | sort -k2 > "$T/there"
comm -23 <(sort "$T/here") <(sort "$T/there") | cut -c67- > "$T/changed"
# What an app no longer has.
comm -13 <(cut -c67- "$T/here" | sort) <(cut -c67- "$T/there" | sort) | grep '^run/profile/webapps/' > "$T/gone" || true
echo "$(wc -l < "$T/changed") files for Anser: $(head -5 "$T/changed" | tr '\n' ' ')"
adb shell 'systemctl stop anser-screen'  # takes Anser along
if [ -s "$T/changed" ]; then
  tar -C "$K" --owner=0 --group=0 -czf "$T/a.tgz" -T "$T/changed"; adb push "$T/a.tgz" $TO/a.tgz > /dev/null
  adb shell "cd $TO && tar xzf a.tgz && rm a.tgz && rm -rf run/profile/startupCache"
fi
if [ -s "$T/gone" ]; then adb push "$T/gone" /run/gone > /dev/null
  adb shell "cd $TO && while IFS= read -r f; do rm -f \"./\$f\"; done < /run/gone; rm /run/gone; find run/profile/webapps -mindepth 1 -type d | sort -r | xargs rmdir 2>/dev/null; true"; fi
# The system's part: an overlay in memory over the read-only image.
cp -r "$H/phone/image/root" "$T/root"; cp "$A"/phone/image/work/anser-{sensors,memory} "$T/root/usr/libexec/"
tar -C "$T/root" --owner=0 --group=0 -czf "$T/r.tgz" .; adb push "$T/r.tgz" /run/r.tgz > /dev/null
adb shell 'mkdir -p /run/dev/new; rm -rf /run/dev/new/*; tar xzf /run/r.tgz -C /run/dev/new
mount | grep -q " on /etc type overlay" && umount -l /etc
# Not /etc itself: some of its files are mounts of their own.
cd /run/dev/new; for d in usr/libexec usr/share/anser etc/*; do [ -d /run/dev/new/$d ] || continue
  mount | grep -q " on /$d type overlay" || { mkdir -p /run/dev/up/$d /run/dev/work/$d; mount -t overlay overlay -o lowerdir=/$d,upperdir=/run/dev/up/$d,workdir=/run/dev/work/$d /$d; }
  cd /run/dev/new/$d; find . -type f | while read -r f; do cmp -s "$f" "/$d/$f" || { mkdir -p "/$d/${f%/*}"; cp "$f" "/$d/$f"; echo "/$d/$f"; }; done; cd /run/dev/new; done
cd /run/dev/new/usr/lib/systemd/system; find . -type f | while read -r f; do cmp -s "$f" "/run/systemd/system/$f" || cmp -s "$f" "/usr/lib/systemd/system/$f" || { mkdir -p "/run/systemd/system/${f%/*}"; cp "$f" "/run/systemd/system/$f"; echo "$f"; }; done
systemctl daemon-reload; systemctl restart anser-devices'
[ -z "${DEV-1}" ] || adb shell "mkdir -p /run/systemd/system/anser.service.d; printf '[Service]\nEnvironment=ANSER_DEV=dev\n' > /run/systemd/system/anser.service.d/dev.conf; systemctl daemon-reload"
adb forward tcp:2829 tcp:2828 > /dev/null
adb shell 'systemctl start anser-screen anser; for i in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15; do sleep 1; grep -qi ":0B0C " /proc/net/tcp && break; done; sleep 7; systemctl is-active anser anser-devices' | tr '\n' ' '; echo
