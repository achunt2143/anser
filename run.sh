#!/bin/bash
# Start Anser in a window: the app server, then the engine with Rhea.
#   ./run.sh            phone-sized window (390x844)
#   ./run.sh 412x915    another size
A="$HOME/anser"; SIZE="${1:-390x844}"
BIN="$A/src/gecko-b2g/obj-anser/dist/bin"
[ -d "$A/run/profile/webapps/system" ] || "$A/rhea/build.sh" || exit 1
mkdir -p "$A/logs"

if ! curl -s -o /dev/null -m 2 http://system.localhost:8081/manifest.webapp; then
  "$A/run-daemon.sh" > "$A/logs/daemon.log" 2>&1 &
  DAEMON=$!
  trap 'kill $DAEMON 2>/dev/null' EXIT
  for _ in $(seq 40); do
    curl -s -o /dev/null -m 1 http://system.localhost:8081/manifest.webapp && break
    sleep 0.25
  done
fi

# Without a camera, the engine's moving test picture stands in for one.
USERJS="$A/run/profile/user.js"
sed -i '/media.navigator.streams.fake/d' "$USERJS"
ls /dev/video* > /dev/null 2>&1 || echo 'user_pref("media.navigator.streams.fake", true);' >> "$USERJS"

# dev.sh sets this: act focused even while another window is in front.
sed -i '/focusmanager.testmode\|remote.prefs.recommended/d' "$USERJS" "$A/run/profile/prefs.js" 2>/dev/null
[ -n "$ANSER_DEV" ] && cat >> "$USERJS" <<'PREFS'
user_pref("focusmanager.testmode", true);
user_pref("remote.prefs.recommended", false);
PREFS

# The engine offers the fonts in this folder to every page.
install -Dm644 "$A/rhea/skin/fonts/Inter.ttf" "$BIN/fonts/Inter.ttf"

# Stale startup caches would hide changes to the system app.
rm -rf "$A/run/profile/startupCache"
cd "$BIN" || exit 1
MOZ_ENABLE_WAYLAND=1 LD_LIBRARY_PATH="$BIN" \
  "$BIN/b2g" --no-remote --profile "$A/run/profile" \
  --type=desktop --size="$SIZE" ${ANSER_ARGS} 2>&1 | tee "$A/logs/run.log"
