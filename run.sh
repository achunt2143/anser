#!/bin/bash
# Start Anser in a window: the app server, then the engine with Rhea.
#   ./run.sh            phone-sized window (390x844)
#   ./run.sh 412x915    another size
#   ANSER_ENGINE=esr153 ./run.sh    on the new engine, with a profile of its own
A="$HOME/anser"; SIZE="${1:-390x844}"
case "$ANSER_ENGINE" in
  esr153) TREE=gecko-esr153; NAME=anser; PROFILE="$A/run/profile-esr153";;
  *) TREE=gecko-b2g; NAME=b2g; PROFILE="$A/run/profile";;
esac
BIN="$A/src/$TREE/obj-anser/dist/bin"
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

# The new engine shows the same apps; its data and settings are its own.
if [ "$PROFILE" != "$A/run/profile" ]; then
  mkdir -p "$PROFILE/rhea"
  ln -sfn ../profile/webapps "$PROFILE/webapps"
  cp "$A"/run/profile/rhea/{registry,settings-default}.json "$PROFILE/rhea/"
  cp "$A/run/profile/user.js" "$PROFILE/user.js"
fi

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
  "$BIN/$NAME" --no-remote --profile "$PROFILE" \
  --type=desktop --size="$SIZE" ${ANSER_ARGS} 2>&1 | tee "$A/logs/run${ANSER_ENGINE:+-$ANSER_ENGINE}.log"
