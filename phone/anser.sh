#!/bin/sh
# Anser on the phone. Everything lives in /userdata/anser, for both ways to run:
#   inside LuneOS, as an app:  anser.sh start [dev] | stop | log
#   as a system of its own:    anser.sh own   restarts the phone into it, once
#     (check: could it?). The LuneOS app in phone/luneos-app does the same;
#     its services use run-daemon and run-engine
A=/userdata/anser; ID=5599
# A user of its own, without rights over the system: 505 may open windows, 44,
# 1004, 1005, 506 and 1013 are video, input, audio, pulse-access and media.
as() { exec /usr/bin/setpriv --reuid=$ID --regid=505 --groups=505,44,1004,1005,506,1013 --no-new-privs --inh-caps=-all "$@"; }
# Which computers may connect over USB: LuneOS's list, for Anser's own system.
computers() { [ -s /var/lib/adbd/adb_keys ] || { echo "LuneOS has no list of allowed computers"; return 1; }
  (umask 077; cp /var/lib/adbd/adb_keys $A/adb_keys.new && mv $A/adb_keys.new $A/adb_keys); }
# What the phone's clock, which counts from 1970, is behind by; and the zone.
clock() { r=$(cat /sys/class/rtc/rtc0/since_epoch); [ "$(date +%Y)" -ge 2025 ] && echo $(($(date +%s) - r)) > $A/clock-offset
  z=$(readlink -f /etc/localtime); echo "${z#*/zoneinfo/}" > $A/zone; }
prepare() { mkdir -p $A/home $A/run/daemon/cwd; find $A/home $A/run ! -user $ID -exec chown -h $ID:505 {} +; }
# The group the processor serves first, as Android does for the app in front, and
# more speed for 0.3 s after each touch. The caller and what it starts join it.
front() { g=/sys/fs/cgroup/schedtune/anser; b=/sys/devices/system/cpu/cpu_boost
  [ -d "${g%/*}" ] || return 0
  mkdir -p $g; echo 30 > $g/schedtune.boost; echo 1 > $g/schedtune.prefer_idle; echo $$ > $g/cgroup.procs
  [ -w $b/input_boost_ms ] && { echo "0:2016000 4:1536000" > $b/input_boost_freq; echo 300 > $b/input_boost_ms; }; return 0; }
wait_daemon() {
  n=0; until curl -s -o /dev/null -m 1 http://system.localhost:8081/manifest.webapp; do
    n=$((n+1)); [ $n -gt 60 ] && { echo "the background service did not answer"; exit 1; }; sleep 0.5; done; }
stop() { systemctl stop anser anser-daemon 2>/dev/null; systemctl reset-failed anser anser-daemon 2>/dev/null; }
# Slot B must hold Anser's start-up image, whole, before it is chosen.
check() {
  [ -s /userdata/anser.img ] && [ -s $A/anser-boot.img ] || { echo "Anser's own system is not installed"; exit 1; }
  dd if=/dev/disk/by-partlabel/boot_b bs=4096 count=$(($(stat -c %s $A/anser-boot.img) / 4096)) 2>/dev/null | cmp -s - $A/anser-boot.img ||
    { echo "slot B does not hold Anser's start-up image"; exit 1; }
  [ "$($A/anser-slot)" = a ] || { echo "the phone's slots are not as expected"; exit 1; }; }
export HOME=$A/home
case "$1" in
start)
  stop; prepare
  systemd-run -q --unit=anser-daemon -p MemoryMax=400M -p OOMScoreAdjust=300 /bin/sh $A/anser.sh run-daemon || exit 1
  wait_daemon
  systemd-run -q --unit=anser -p MemoryMax=1500M -p OOMScoreAdjust=300 -p TimeoutStopSec=8 \
    $ANSER_ENV /bin/sh $A/anser.sh run-engine $2 || exit 1
  echo started ;;
stop) stop; echo stopped ;;
log) journalctl -u anser -u anser-daemon --no-pager -n "${2:-60}" ;;
check) check ;;
own)
  check
  computers; clock
  $A/anser-slot b || exit 1
  sync; systemctl reboot ;;
prepare) prepare ;;
computers) computers ;;
front) front ;;
clock) clock ;;
wait-daemon) wait_daemon ;;
run-daemon)
  front
  cd $A/run/daemon/cwd || exit 1
  export RUST_LOG=warn LD_LIBRARY_PATH=$A/lib
  as $A/run/daemon/api-daemon $A/run/daemon.toml ;;
run-engine)
  front
  cd $A/engine || exit 1
  [ "$2" = dev ] && DEV="--marionette --remote-allow-system-access"
  # The cameras need Anser's own system. Inside LuneOS there is a test picture.
  [ -d /run/anser ] && fake=false || fake=true
  sed -i "s/\(media.navigator.streams.fake\", \)[a-z]*/\1$fake/" "${ANSER_PROFILE:-$A/run/profile}/user.js"
  export XDG_CACHE_HOME=$A/home/.cache XDG_CONFIG_HOME=$A/home/.config XDG_DATA_HOME=$A/home/.local/share
  export XDG_RUNTIME_DIR="${ANSER_XDG:-/tmp/xdg}" WAYLAND_DISPLAY=wayland-0 MOZ_ENABLE_WAYLAND=1 GDK_BACKEND=wayland NO_AT_BRIDGE=1
  export PULSE_SERVER=unix:/run/pulse/native
  # For Android's graphics driver (libhybris): it wants thread memory of the
  # reserved kind, of which the engine alone takes 6 KB. Too little, and the
  # engine draws without the graphics chip.
  export EGL_PLATFORM=wayland GLIBC_TUNABLES=glibc.rtld.optional_static_tls=32768
  export GSETTINGS_SCHEMA_DIR=$A/share/glib-2.0/schemas GSETTINGS_BACKEND=memory LD_LIBRARY_PATH=$A/engine:$A/lib
  engine=$A/engine/anser; [ -x $engine ] || engine=$A/engine/b2g  # b2g: Gecko 123, until December 2026
  as $engine --no-remote --profile "${ANSER_PROFILE:-$A/run/profile}" --type=session $DEV ;;
*) echo "usage: anser.sh start [dev] | stop | log | check | own" ;;
esac
