#!/bin/bash
# Copy out/phone/anser to a connected phone (/userdata/anser), which may run
# LuneOS or Anser's own system. Data that Anser wrote there stays; only the
# program and its apps are replaced, once the new files are there and checked.
#   phone/push.sh keep     keeps the engine and the profile of before, as
#                          engine-old and run/profile-old
set -e
cd "$(readlink -f "$HOME/anser")/out/phone"; [ -e complete ] || { echo "run make-kit.sh first"; exit 1; }; T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
tar --owner=0 --group=0 -cf - anser | gzip -1 > "$T/k.tgz"; (cd anser; find . -type f -print0 | xargs -0 sha256sum) > "$T/sums"
adb shell 'rm -rf /userdata/anser-new; mkdir /userdata/anser-new'
adb push "$T/k.tgz" /userdata/anser-new/k.tgz > /dev/null; adb push "$T/sums" /userdata/anser-new/sums > /dev/null
[ "$(adb shell 'cd /userdata/anser-new && tar xzf k.tgz && rm k.tgz && cd anser && sha256sum -c ../sums > ../bad 2>&1 && echo whole' | tr -d '\r')" = whole ] || { echo "the copy is damaged"; exit 1; }
adb shell "KEEP=$1"'; own=; [ -d /run/anser ] && own=1
if [ $own ]; then systemctl stop anser-screen anser anser-daemon; else sh /userdata/anser/anser.sh stop >/dev/null 2>&1; fi
N=/userdata/anser-new/anser; cd /userdata/anser || exit 1
if [ "$KEEP" = keep ]; then
  if [ -e engine-old ] || [ -e run/profile-old ]; then echo "engine-old is there already and stays"
  else mv engine engine-old; cp -a run/profile run/profile-old; fi
fi
rm -rf engine lib run/profile/webapps run/profile/startupCache
mv $N/engine $N/lib . && mv $N/run/profile/webapps run/profile/ && cp -a $N/. . && rm -rf /userdata/anser-new; sync
[ -z "$own" ] || { sh anser.sh prepare; systemctl start anser-daemon anser-screen anser; }
echo copied'
