#!/bin/sh
# Builds the app and installs it in LuneOS with LuneOS's own installer. LuneOS has to be running, with USB debugging on.
# "remove" takes it off again.
set -e
H=$(cd "$(dirname "$0")" && pwd); ID=org.anser.start; BUS=luna://com.webos.appInstallService
adb shell '[ ! -d /run/anser ] && [ -e /usr/bin/luna-send ]' || { echo "Start LuneOS first: this phone runs something else."; exit 1; }
if [ "$1" = remove ]; then
  call=remove; args="{\"id\":\"$ID\",\"subscribe\":true}"; end=removed
else
  "$H/build.sh"
  adb push "$H"/../../out/phone/${ID}_*_all.ipk /tmp/$ID.ipk > /dev/null
  adb push "$H/../anser.sh" /userdata/anser/anser.sh > /dev/null
  adb shell chmod 755 /userdata/anser/anser.sh  # root runs it, so nobody else may change it
  call=install; args="{\"id\":\"$ID\",\"ipkUrl\":\"/tmp/$ID.ipk\",\"subscribe\":true}"; end=installed
fi
adb shell "luna-send -i '$BUS/$call' '$args' > /tmp/$ID.log 2>&1 & p=\$!; i=0
  while [ \$i -lt 40 ] && ! grep -qiE '\"state\": *\"($end|[a-z ]*fail[a-z ]*)\"|\"returnValue\": *false' /tmp/$ID.log; do sleep 1; i=\$((i+1)); done
  kill \$p; cat /tmp/$ID.log; rm -f /tmp/$ID.ipk; grep -qi '\"state\": *\"$end\"' /tmp/$ID.log" && echo "$ID: $end"
