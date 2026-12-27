#!/bin/bash
# frames.sh <folder> <commands of rhea/tools/anser.mjs ...>
# Saves every frame the engine really hands to the phone's display while the
# commands run, as <number>_<ms>.png. "anser.mjs shot" draws the page anew, so it
# never shows a fault of the last step: a wrong buffer, a frame that is missing.
# Needs phone/dev.sh first (remote control, ANSER_DEV). The phone's log then has a
# line "frame: buffer age ..." for each. Example, an unlock:
#   phone/tests/frames.sh /tmp/unlock swipe 180 590 310 590 300 -- wait 1500
# Each frame takes 8 MB of the phone's memory. If the connection drops, nobody ends
# the recording, so it ends itself after 15 s.
set -e; export MARIONETTE_PORT=2829; TO="$1"; shift; D=/run/anser-frames
[ ! -e "$TO" ] || { echo "$TO exists"; exit 1; }
adb shell "rm -rf $D; mkdir $D; chmod 777 $D"
STOP="const f = [...await window.windowUtils.stopCompositionRecording(false).then(r => r.frames || r)]; let n = 0;
for (const x of f) { await IOUtils.write('$D/' + String(n++).padStart(4, '0') + '_' + Math.round(x.timeOffset) + '.png', Uint8Array.from(atob(x.dataUri.split(',')[1]), c => c.charCodeAt(0))); }
return n + ' frames';"
node "$(dirname "$(readlink -f "$0")")/../../rhea/tools/anser.mjs" chrome 'await window.windowUtils.stopCompositionRecording(false).catch(() => {}); await window.windowUtils.startCompositionRecording(); window.clearTimeout(window.anserFrames); window.anserFrames = window.setTimeout(() => window.windowUtils.stopCompositionRecording(false).catch(() => {}), 15000)' -- "$@" -- chrome "$STOP"
adb pull $D "$TO" > /dev/null; adb shell "rm -rf $D"
