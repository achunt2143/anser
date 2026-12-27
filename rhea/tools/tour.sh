#!/bin/bash
# Open apps one after the other on a running Anser and save a picture of each.
#   tools/tour.sh <output folder> <app>...
out="$1"; shift; here="$(dirname "$0")"; mkdir -p "$out"
# On the new engine: LOG=~/anser/logs/run-esr153.log MARIONETTE_PORT=2829
log="${LOG:-$HOME/anser/logs/run.log}"
for app in "$@"; do
  entry=""; host="$app"
  case "$app" in dialer|contacts) entry="$app"; host=communications;; esac
  before=$(wc -c < "$log")
  node "$here/anser.mjs" js "applications.installedApps['http://$host.localhost:8081/manifest.webapp'].launch('$entry')" -- wait "${WAIT:-4000}" -- shot "$out/$app.png" > /dev/null
  echo "== $app"
  tail -c +$((before + 1)) "$log" | grep -a "$host.localhost\|JavaScript error\|console.error" |
    grep -av "services.settings\|Marionette" | cut -c1-220 | awk '!s[$0]++' | head -8
done
