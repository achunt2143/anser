#!/bin/bash
# Start Anser in a window: the app server, then the engine with Rhea.
#   ./run.sh            phone-sized window (390x844)
#   ./run.sh 412x915    another size
A="$HOME/anser"; SIZE="${1:-390x844}"
BIN="$A/src/gecko-esr153/obj-anser/dist/bin"
# The build puts the apps here. Until December 2026 it was the old engine's
# profile, too; what one kept there then is left alone.
BUILT="$A/run/profile"
PROFILE="$A/run/profile-esr153"
[ -x "$BIN/anser" ] || { echo "The engine is not built yet: ./build-esr153.sh"; exit 1; }
[ -d "$BUILT/webapps/system" ] || "$A/rhea/build.sh" || exit 1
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

mkdir -p "$PROFILE/rhea"
ln -sfn ../profile/webapps "$PROFILE/webapps"
cp "$BUILT"/rhea/{registry,settings-default}.json "$PROFILE/rhea/"
cp "$BUILT/user.js" "$PROFILE/user.js"

# Without a camera, the engine's moving test picture stands in for one.
USERJS="$PROFILE/user.js"
sed -i '/media.navigator.streams.fake/d' "$USERJS"
ls /dev/video* > /dev/null 2>&1 || echo 'user_pref("media.navigator.streams.fake", true);' >> "$USERJS"

# dev.sh sets this: act focused even while another window is in front.
sed -i '/focusmanager.testmode\|remote.prefs.recommended\|marionette.port/d' "$USERJS" "$PROFILE/prefs.js" 2>/dev/null
[ -n "$ANSER_DEV" ] && cat >> "$USERJS" <<PREFS
user_pref("focusmanager.testmode", true);
user_pref("remote.prefs.recommended", false);
user_pref("marionette.port", ${MARIONETTE_PORT:-2828});
PREFS

# The engine offers the fonts in this folder to every page.
install -Dm644 -t "$BIN/fonts" "$A"/rhea/skin/fonts/*.ttf

# Stale startup caches would hide changes to the system app.
rm -rf "$PROFILE/startupCache"
cd "$BIN" || exit 1
MOZ_ENABLE_WAYLAND=1 LD_LIBRARY_PATH="$BIN" \
  "$BIN/anser" --no-remote --profile "$PROFILE" \
  --type=desktop --size="$SIZE" ${ANSER_ARGS} 2>&1 | tee "$A/logs/run.log"
