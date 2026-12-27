#!/bin/sh
exec >/dev/ttyAMA0 2>&1
echo "CHECK slot $(anser-slot) table $({ dd if=/dev/mmcblk0 bs=512 count=34; dd if=/dev/mmcblk0 bs=512 skip=$((67108864-33)) count=33; } 2>/dev/null | md5sum | cut -c1-32)"
echo "CHECK mounts"; grep -E "userdata| / |/var |/home |android" /proc/mounts | cut -c1-110
echo "CHECK luneos: $(cat /userdata/luneos-data/mark) $(ls /userdata/luneos-data /userdata/android-data | tr '\n' ' ') all: $(ls /userdata | tr '\n' ' ')"
for i in $(seq 40); do sleep 45
echo "CHECK $i up $(cut -d. -f1 /proc/uptime) $(for u in anser-way-back anser-prepare android-system anser-screen anser-daemon anser android-tools-adbd anser-power.path; do printf '%s=%s ' $u $(systemctl is-active $u); done) failed: $(systemctl --failed --plain --no-legend | cut -d' ' -f1 | tr '\n' ' ') window: $(journalctl -b -o cat --no-pager | grep -c 'anser: ')"
[ $i -ge 5 ] && { ls -la /run/anser /tmp/xdg; ps -eo user,rss,args --sort=-rss | head -n 12 | cut -c1-110; journalctl -b -p err --no-pager -o cat | grep -v libcutils | sort | uniq -c | sort -rn | head -n 25; }
done
