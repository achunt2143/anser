#!/bin/bash
# Copies Anser's own system next to LuneOS's on the phone: /userdata/anser.img.
# Writes no slot. "try" then starts it once from the computer's copy of the
# start-up image, also without writing a slot; the next restart is LuneOS.
set -e; cd "$(dirname "$(readlink -f "$0")")/../../out/phone"
[ "$(adb shell '. /run/luneos-device/device.env; echo $LUNEOS_DEVICE_CODENAME' | tr -d '\r')" = pioneer ] || { echo "no Xperia XA2 with LuneOS on USB"; exit 1; }
adb shell '[ -x /userdata/anser/engine/anser ]' || { echo "run phone/push.sh first"; exit 1; }
S=$(sha256sum < anser.img | cut -c1-64)
if [ "$(adb shell 'sha256sum < /userdata/anser.img 2>/dev/null' | cut -c1-64)" != "$S" ]; then
  gzip -1 -c anser.img > anser.img.gz
  # Room for the packed copy, the new image next to the old one, and 200 MB to breathe.
  NEED=$(( ($(stat -c %s anser.img) + $(stat -c %s anser.img.gz)) / 1048576 + 200 ))
  ROOM=$(adb shell 'df -m /userdata | tail -n 1' | awk '{print $4}')
  [ "$ROOM" -gt "$NEED" ] || { rm anser.img.gz; echo "too little room on the phone: $ROOM MB, $NEED needed"; exit 1; }
  adb push anser.img.gz /userdata/anser.img.gz > /dev/null; rm anser.img.gz
  adb shell 'cd /userdata && gzip -dc anser.img.gz > anser.img.new && rm anser.img.gz && sync'
  [ "$(adb shell 'sha256sum < /userdata/anser.img.new' | cut -c1-64)" = "$S" ] || { echo "the copy is damaged"; exit 1; }
  adb shell 'chmod 644 /userdata/anser.img.new && mv /userdata/anser.img.new /userdata/anser.img && sync'  # LuneOS's shell lets everybody write
fi
adb shell 'chmod 644 /userdata/anser.img'
for f in ../../phone/anser.sh ../../phone/image/work/anser-slot anser-boot.img; do adb push "$f" /userdata/anser/ > /dev/null; done
# The computers allowed over USB: LuneOS asks for them, Anser cannot yet.
adb shell 'chmod 755 /userdata/anser/anser.sh /userdata/anser/anser-slot; sh /userdata/anser/anser.sh computers && sh /userdata/anser/anser.sh clock; cd /userdata/anser; chmod go-w anser-boot.img zone clock-offset home; sync' || exit 1
echo "anser.img is on the phone, checked"
[ "$1" = try ] || exit 0
adb shell 'systemctl reboot --reboot-argument=bootloader' || true
for i in $(seq 60); do fastboot devices | grep -q fastboot && break; sleep 1; done
fastboot devices | grep -q fastboot || { echo "the phone did not reach fastboot; hold the power button to start LuneOS"; exit 1; }
fastboot boot anser-boot.img
echo "started; with USB debugging: adb shell journalctl -b"
