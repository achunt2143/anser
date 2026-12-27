#!/bin/bash
# Copy out/phone/anser to a connected phone that runs LuneOS (/userdata/anser).
# Data that Anser wrote there stays; only the program and its apps are replaced.
set -e
cd "$(readlink -f "$HOME/anser")/out/phone"; [ -e complete ] || { echo "run make-kit.sh first"; exit 1; }; T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
tar --owner=0 --group=0 -czf "$T/k.tgz" anser; (cd anser; find . -type f -print0 | xargs -0 sha256sum) > "$T/sums"
adb shell 'sh /userdata/anser/anser.sh stop >/dev/null 2>&1; true'
adb push "$T/k.tgz" /userdata/anser-new.tgz > /dev/null; adb push "$T/sums" /tmp/anser.sums > /dev/null
adb shell 'cd /userdata && rm -rf anser/engine anser/lib anser/run/profile/webapps anser/run/profile/startupCache && tar xzf anser-new.tgz && rm anser-new.tgz && cd anser && sha256sum -c /tmp/anser.sums 2>&1 | grep -v ": OK"; rm -f /tmp/anser.sums; echo copied'
