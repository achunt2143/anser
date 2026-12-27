#!/bin/sh
# Anser on the phone. Everything lives in /userdata/anser, for both ways to run:
#   inside LuneOS, as an app:  anser.sh start [dev] | stop | log
#   as a system of its own:    anser.sh own   restarts the phone into it, once;
#     its services use run-daemon and run-engine
A=/userdata/anser; ID=5599
# A user of its own, without rights over the system: 505 may open windows, 44,
# 1004, 1005, 506 and 1013 are video, input, audio, pulse-access and media.
as() { exec /usr/bin/setpriv --reuid=$ID --regid=505 --groups=505,44,1004,1005,506,1013 --no-new-privs --inh-caps=-all "$@"; }
# Which computers may connect over USB: LuneOS's list, for Anser's own system.
computers() { [ -s /var/lib/adbd/adb_keys ] || { echo "LuneOS has no list of allowed computers"; return 1; }
  (umask 077; cp /var/lib/adbd/adb_keys $A/adb_keys.new && mv $A/adb_keys.new $A/adb_keys); }
prepare() { mkdir -p $A/home $A/run/daemon/cwd; find $A/home $A/run ! -user $ID -exec chown -h $ID:505 {} +; }
wait_daemon() {
  n=0; until curl -s -o /dev/null -m 1 http://system.localhost:8081/manifest.webapp; do
    n=$((n+1)); [ $n -gt 60 ] && { echo "the background service did not answer"; exit 1; }; sleep 0.5; done; }
stop() { systemctl stop anser anser-daemon 2>/dev/null; systemctl reset-failed anser anser-daemon 2>/dev/null; }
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
own)
  # Slot B must hold Anser's start-up image, whole, before it is chosen.
  [ -s /userdata/anser.img ] && [ -s $A/anser-boot.img ] || { echo "Anser's own system is not installed"; exit 1; }
  head -c "$(stat -c %s $A/anser-boot.img)" /dev/disk/by-partlabel/boot_b | cmp -s - $A/anser-boot.img ||
    { echo "slot B does not hold Anser's start-up image"; exit 1; }
  [ "$($A/anser-slot)" = a ] || { echo "the phone's slots are not as expected"; exit 1; }
  computers
  $A/anser-slot b || exit 1
  sync; systemctl reboot ;;
prepare) prepare ;;
computers) computers ;;
wait-daemon) wait_daemon ;;
run-daemon)
  cd $A/run/daemon/cwd || exit 1
  export RUST_LOG=warn LD_LIBRARY_PATH=$A/lib
  as $A/run/daemon/api-daemon $A/run/daemon.toml ;;
run-engine)
  cd $A/engine || exit 1
  [ "$2" = dev ] && DEV=--marionette
  export XDG_CACHE_HOME=$A/home/.cache XDG_CONFIG_HOME=$A/home/.config XDG_DATA_HOME=$A/home/.local/share
  export XDG_RUNTIME_DIR="${ANSER_XDG:-/tmp/xdg}" WAYLAND_DISPLAY=wayland-0 MOZ_ENABLE_WAYLAND=1 GDK_BACKEND=wayland NO_AT_BRIDGE=1
  # For Android's graphics driver (libhybris).
  export EGL_PLATFORM=wayland GLIBC_TUNABLES=glibc.rtld.optional_static_tls=8192
  export GSETTINGS_SCHEMA_DIR=$A/share/glib-2.0/schemas GSETTINGS_BACKEND=memory LD_LIBRARY_PATH=$A/engine:$A/lib
  as $A/engine/b2g --no-remote --profile "${ANSER_PROFILE:-$A/run/profile}" --type=session $DEV ;;
*) echo "usage: anser.sh start [dev] | stop | log | own" ;;
esac
