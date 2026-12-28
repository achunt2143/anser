#!/bin/bash
# Rhea together with Pyxis, in a window: Rhea is the shell of Pyxis's display
# server (Evo), next to its message bus (Echo) and its apps.
#
#   ./run-with-pyxis.sh                          Rhea with Pyxis's apps on Home
#   ./run-with-pyxis.sh gnome-calculator         and a program of this computer
#   SIZE=800x1000 ./run-with-pyxis.sh            another size
#
# PYXIS       Pyxis's source, on its branch "anser-shared", built with
#               cargo build --release -p pyxis-evo -p pyxis-echo
# PYXIS_BIN   where its programs are (default: run/pyxis/bin, then $PYXIS/target/release)
# PYXIS_APPS  Pyxis's apps, built (pyxis-experience/packages/apps)
#
# Echo runs its services in a closed box: it sees this computer's files without
# being able to change them, no network, and nothing of the running system. Pyxis's
# Files shows sample files there, because no real user is signed in. Rhea
# is in a box, too, only to see Pyxis's folders where they belong. Inside one the
# engine's sandbox cannot use all it has, so this is for trying, not for daily use.
A="$HOME/anser"; RUN="$A/run/pyxis"; SIZE="${SIZE:-390x844}"
PYXIS="${PYXIS:-$HOME/geckos/geckos}"
[ -n "$PYXIS_BIN" ] || PYXIS_BIN="$RUN/bin"
[ -x "$PYXIS_BIN/evo" ] || PYXIS_BIN="$PYXIS/target/release"
PYXIS_APPS="${PYXIS_APPS:-$HOME/geckos/pyxis-experience/packages/apps}"
ENGINE="$A/src/gecko-esr153/obj-anser/dist/bin"; PROFILE="$A/run/profile-pyxis"
APPS=/usr/share/pyxis/apps

for need in "$PYXIS_BIN/evo" "$PYXIS_BIN/echo-daemon" "$ENGINE/anser"; do
  [ -x "$need" ] || { echo "Not built yet: $need"; exit 1; }
done
command -v bwrap > /dev/null || { echo "bubblewrap is needed (bwrap)"; exit 1; }
[ -d "$A/run/profile/webapps/system" ] || "$A/rhea/build.sh" || exit 1

mkdir -p "$RUN"/{apps,var,home,etc-run} "$RUN/run" "$PROFILE/rhea" "$A/logs"
chmod 700 "$RUN/run"
STARTED=()
# Each has a process group of its own, so what it started ends with it.
stop() {
  for pid in "${STARTED[@]}"; do kill -- "-$pid" 2>/dev/null || kill "$pid" 2>/dev/null; done
  kill "$(cat "$RUN/run/speech-dispatcher/pid/speech-dispatcher.pid" 2>/dev/null)" 2>/dev/null
  wait 2>/dev/null
}
trap stop EXIT
trap 'exit 130' INT TERM

# Pyxis's apps, laid out as on an installed Pyxis.
rm -rf "$RUN/apps"; mkdir "$RUN/apps"
for app in "$PYXIS_APPS"/{contacts,files,notes,tasks}/; do
  id=$(sed -n 's/^ *"id": *"\([^"]*\)".*/\1/p' "$app/manifest.webapp" 2>/dev/null | head -1)
  if [ -n "$id" ] && [ -d "$app/dist" ]; then
    mkdir -p "$RUN/apps/$id"
    cp -r "$app/dist" "$RUN/apps/$id/webroot"
    cp "$app/manifest.webapp" "$RUN/apps/$id/"
    [ -d "$app/assets" ] && cp -r "$app/assets" "$RUN/apps/$id/"
  fi
done
SHARE=(--overlay-src /usr/share --tmp-overlay /usr/share --dir "$APPS" --ro-bind "$RUN/apps" "$APPS")

# Rhea's app server.
if ! curl -s -o /dev/null -m 2 http://system.localhost:8081/manifest.webapp; then
  setsid "$A/run-daemon.sh" > "$A/logs/daemon.log" 2>&1 &
  STARTED+=($!)
fi

# Echo. The apps' data is in run/pyxis/var. One user stands for all apps.
rm -f "$RUN/run/pyxis/echo.sock"
setsid bwrap --ro-bind / / --dev /dev --proc /proc --tmpfs /run --tmpfs /home --tmpfs /media --tmpfs /mnt \
  --bind "$RUN/etc-run" /run/pyxis --bind "$RUN/var" /var/lib "${SHARE[@]}" --bind "$RUN" "$RUN" \
  --ro-bind "$PYXIS_BIN/echo-daemon" "$RUN/echo-daemon" \
  --unshare-user --uid 1001 --gid 1001 --unshare-pid --unshare-net --unshare-ipc --unshare-uts \
  --hostname pyxis --die-with-parent --clearenv --setenv PATH /usr/bin:/bin --setenv LANG C.UTF-8 \
  --setenv HOME "$RUN/home" --setenv XDG_RUNTIME_DIR "$RUN/run" --setenv PYXIS_PER_APP_UID 0 \
  -- "$RUN/echo-daemon" > "$A/logs/echo.log" 2>&1 &
STARTED+=($!)
for _ in $(seq 100); do [ -S "$RUN/run/pyxis/echo.sock" ] && break; sleep 0.1; done

# Evo, in a window of this desktop.
case "$WAYLAND_DISPLAY" in "" | /*) HOST="$WAYLAND_DISPLAY" ;; *) HOST="$XDG_RUNTIME_DIR/$WAYLAND_DISPLAY" ;; esac
rm -f "$RUN"/run/wayland-*
setsid env HOME="$RUN/home" XDG_CONFIG_HOME="$RUN/home/.config" XDG_DATA_HOME="$RUN/home/.local/share" \
  XDG_RUNTIME_DIR="$RUN/run" WAYLAND_DISPLAY="$HOST" EVO_WINDOW_SIZE="$SIZE" EVO_ANIMATIONS=off \
  PYXIS_FIRST_PAINT_FILE="$RUN/run/first-paint" \
  "$PYXIS_BIN/evo" --winit > "$A/logs/evo.log" 2>&1 &
EVO=$!; STARTED+=($EVO)
for _ in $(seq 200); do
  INNER=$(cd "$RUN/run" && ls -d wayland-* 2>/dev/null | grep -v lock | head -1)
  [ -n "$INNER" ] && break; sleep 0.1
done
[ -n "$INNER" ] || { echo "Evo did not start, see logs/evo.log"; exit 1; }

# Rhea, on a profile of its own.
ln -sfn ../profile/webapps "$PROFILE/webapps"
cp "$A"/run/profile/rhea/{registry,settings-default}.json "$PROFILE/rhea/"
cp "$A/run/profile/user.js" "$PROFILE/user.js"
rm -rf "$PROFILE/startupCache"
install -Dm644 -t "$ENGINE/fonts" "$A"/rhea/skin/fonts/*.ttf
inside() {
  exec setsid env -u DISPLAY XDG_RUNTIME_DIR="$RUN/run" WAYLAND_DISPLAY="$INNER" GDK_BACKEND=wayland "$@"
}
BINDS=(); for d in /run/*/; do [ "$d" = /run/pyxis/ ] || [ ! -r "$d" ] || BINDS+=(--bind "$d" "$d"); done
(cd "$ENGINE" && inside env RHEA_IS_SHELL=1 MOZ_ENABLE_WAYLAND=1 LD_LIBRARY_PATH="$ENGINE" \
  bwrap --dev-bind / / --tmpfs /run "${BINDS[@]}" --bind "$RUN/etc-run" /run/pyxis "${SHARE[@]}" -- \
  "$ENGINE/anser" --no-remote --profile "$PROFILE" --name org.pyxis.bloom --kiosk \
  --type=desktop --size="$SIZE" ${ANSER_ARGS}) > "$A/logs/run-with-pyxis.log" 2>&1 &
RHEA=$!; STARTED+=($RHEA)

if [ $# -gt 0 ]; then
  sleep 5
  inside "$@" > "$A/logs/program.log" 2>&1 &
  STARTED+=($!)
fi
echo "Close the window, or press Ctrl+C, to end it."
wait -n "$EVO" "$RHEA"
