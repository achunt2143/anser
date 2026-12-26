#!/bin/sh
# Anser inside LuneOS, as an app.   anser.sh start [dev] | stop | log
# Everything lives in /userdata/anser; LuneOS itself is not changed.
A=/userdata/anser; ID=5599
# A user of its own, without rights over LuneOS: 505 may open windows, 44, 1004,
# 1005, 506 and 1013 are video, input, audio, pulse-access and media.
AS="/usr/bin/setpriv --reuid=$ID --regid=505 --groups=505,44,1004,1005,506,1013 --no-new-privs --inh-caps=-all"
stop() { systemctl stop anser anser-daemon 2>/dev/null; systemctl reset-failed anser anser-daemon 2>/dev/null; }
case "$1" in
start)
  stop
  mkdir -p $A/home $A/run/daemon/cwd; chown -R $ID:505 $A/home $A/run
  systemd-run -q --unit=anser-daemon -p WorkingDirectory=$A/run/daemon/cwd \
    -p MemoryMax=400M -p OOMScoreAdjust=300 --setenv=HOME=$A/home --setenv=RUST_LOG=warn --setenv=LD_LIBRARY_PATH=$A/lib \
    $AS $A/run/daemon/api-daemon $A/run/daemon.toml || exit 1
  n=0; until curl -s -o /dev/null -m 1 http://system.localhost:8081/manifest.webapp; do
    n=$((n+1)); [ $n -gt 60 ] && { echo "the background service did not answer"; exit 1; }; sleep 0.5; done
  [ "$2" = dev ] && DEV=--marionette
  # EGL_PLATFORM and the TLS setting: for Android's graphics driver (libhybris).
  systemd-run -q --unit=anser -p WorkingDirectory=$A/engine \
    -p MemoryMax=1500M -p OOMScoreAdjust=300 -p TimeoutStopSec=8 \
    --setenv=HOME=$A/home --setenv=XDG_CACHE_HOME=$A/home/.cache --setenv=XDG_CONFIG_HOME=$A/home/.config \
    --setenv=XDG_DATA_HOME=$A/home/.local/share --setenv=XDG_RUNTIME_DIR=/tmp/xdg --setenv=WAYLAND_DISPLAY=wayland-0 \
    --setenv=EGL_PLATFORM=wayland --setenv=GLIBC_TUNABLES=glibc.rtld.optional_static_tls=8192 \
    --setenv=MOZ_ENABLE_WAYLAND=1 --setenv=GDK_BACKEND=wayland --setenv=NO_AT_BRIDGE=1 \
    --setenv=GSETTINGS_SCHEMA_DIR=$A/share/glib-2.0/schemas --setenv=GSETTINGS_BACKEND=memory \
    --setenv=LD_LIBRARY_PATH=$A/engine:$A/lib $ANSER_ENV \
    $AS $A/engine/b2g --no-remote --profile $A/run/profile --type=session $DEV || exit 1
  echo started ;;
stop) stop; echo stopped ;;
log) journalctl -u anser -u anser-daemon --no-pager -n "${2:-60}" ;;
*) echo "usage: anser.sh start [dev] | stop | log" ;;
esac
