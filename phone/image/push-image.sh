#!/bin/bash
# Copies Anser's own system next to LuneOS's on the phone: /userdata/anser.img.
# Writes no slot. "try" then starts it once from the computer's copy of the
# start-up image, also without writing a slot; the next restart is LuneOS.
set -e; cd "$(dirname "$(readlink -f "$0")")/../../out/phone"
S=$(sha256sum < anser.img | cut -c1-64)
if [ "$(adb shell 'sha256sum < /userdata/anser.img 2>/dev/null' | cut -c1-64)" != "$S" ]; then
  [ "$(adb shell 'df -m /userdata | tail -n 1' | awk '{print $4}')" -gt 2500 ] || { echo "too little room on the phone"; exit 1; }
  gzip -1 -c anser.img > anser.img.gz; adb push anser.img.gz /userdata/anser.img.gz > /dev/null; rm anser.img.gz
  adb shell 'cd /userdata && gzip -dc anser.img.gz > anser.img.new && rm anser.img.gz && sync'
  [ "$(adb shell 'sha256sum < /userdata/anser.img.new' | cut -c1-64)" = "$S" ] || { echo "the copy is damaged"; exit 1; }
  adb shell 'mv /userdata/anser.img.new /userdata/anser.img && sync'
fi
echo "anser.img is on the phone, checked"
[ "$1" = try ] || exit 0
adb shell 'systemctl reboot --reboot-argument=bootloader' || true
for i in $(seq 60); do fastboot devices | grep -q fastboot && break; sleep 1; done
fastboot boot anser-boot.img
