#!/bin/bash
# Uses the phone like somebody in a hurry, for some rounds: opens every app, goes
# Home, pulls the tray, opens the task view, switches the screen off and on. Says
# what is left of the memory, and whether anything crashed or dropped. Needs phone/dev.sh.
#   phone/tests/stress.sh [rounds]
cd "$(readlink -f "$HOME/anser")"; export MARIONETTE_PORT=${MARIONETTE_PORT:-2829}; A="node rhea/tools/anser.mjs"
APPS="settings sms clock calendar contacts email search gallery music video fm costcontrol dialer camera"
state() { adb shell 'echo "$(awk "/MemAvailable/{print int(\$2/1024)}" /proc/meminfo) MB free, $(cat /proc/[0-9]*/oom_score_adj 2>/dev/null | grep -c "^[12][0-9][0-9]$") pages, engine $(awk "/VmRSS/{print int(\$2/1024)}" /proc/$(pidof anser | tr " " "\n" | sort -n | head -n 1)/status) MB, files $(ls /proc/$(pidof anser | tr " " "\n" | sort -n | head -n 1)/fd | wc -l), restarts $(systemctl show anser -p NRestarts --value)"'; }
began="$(adb shell date +%H:%M:%S)"; echo "start: $(state)"
for r in $(seq "${1:-3}"); do
  for a in $APPS; do
    $A js "const app=applications.installedApps['http://$a.localhost:8081/manifest.webapp']; if(app) app.launch('$a'==='dialer'?'dialer':undefined); return !!app" > /dev/null || echo "  $a: no answer"; sleep 0.7
    case $((RANDOM % 5)) in
      0) $A js "window.dispatchEvent(new CustomEvent('home')); return 1" > /dev/null;;
      1) $A swipe 180 5 180 560 200 -- wait 300 swipe 180 583 180 60 200 > /dev/null;;
      2) $A js "window.dispatchEvent(new CustomEvent('taskmanagershow')); return 1" > /dev/null; sleep 0.4; $A js "window.dispatchEvent(new CustomEvent('home')); return 1" > /dev/null;;
      3) $A js "ScreenManager.turnScreenOff(true); return 1" > /dev/null; sleep 0.6; $A js "ScreenManager.turnScreenOn(); return 1" > /dev/null; sleep 0.3; $A swipe 180 590 310 590 200 -- wait 300 > /dev/null;;
    esac
  done
  echo "round $r: $(state)"
done
adb shell "journalctl --since '$began' --no-pager -o cat | grep -ci 'segfault\|SIGSEGV\|SIGABRT\|dumped core\|MOZ_CRASH\|Hit MOZ' | sed 's/^/crashes: /'; journalctl -u anser-memory --since '$began' --no-pager -o cat | cut -c1-110; dmesg | grep -c 'USB_STATE=DISCONNECTED' | sed 's/^/USB drops since the start of the phone: /'"
