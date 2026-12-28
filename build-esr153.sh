#!/bin/bash
# Build the engine on Firefox ESR 153. Log: ~/anser/logs/build-esr153.log
# ENGINE_APP=vela builds Pyxis's Vela instead; the source needs its changes too.
# ENGINE_ARCH=arm64 builds for a phone (phone/make-sysroot.sh once before).
#
# The build is a service of its own with a limit on its memory: a compiler that
# grows too big fails, and nothing else on the computer has to give way for it.
# It also gives way to other work: it starts when there is 8 GB to spare, pauses
# below 5 GB, and below 2.5 GB it stops and goes on later where it was.
#   MEMORY=20G ./build-esr153.sh                    another limit (default 18G)
#   systemctl --user stop anser-build               stop it (press Ctrl+C first)
if [ -z "$ANSER_IN_SERVICE" ]; then
  RESULT="$HOME/anser/logs/build-esr153.result"
  unit() { systemctl --user "$@" anser-build 2>/dev/null; }
  spare() { awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo; }
  say() { echo "$(date +%T) $*"; }
  trap 'unit thaw; unit stop; exit 130' INT TERM

  while :; do
    until [ "$(spare)" -gt 8000 ]; do
      [ -n "$waiting" ] || say "waiting for memory, $(spare) MB to spare"
      waiting=1; sleep 5
    done
    say "building"; waiting= paused= short=
    : > "$RESULT"
    systemd-run --user --unit=anser-build --collect --wait --quiet \
      -p MemoryMax="${MEMORY:-18G}" -p MemorySwapMax=1G -p OOMPolicy=continue \
      -p OOMScoreAdjust=500 -p Nice=5 -p WorkingDirectory="$HOME/anser" \
      -E ANSER_IN_SERVICE=1 -E ANSER_RELEASE -E ENGINE_APP -E ENGINE_ARCH -E JOBS -E PATH="$PATH" \
      -p StandardOutput="truncate:$RESULT" -p StandardError="truncate:$RESULT" \
      "$HOME/anser/build-esr153.sh" "$@" &
    run=$!
    while kill -0 $run 2>/dev/null; do
      sleep 3; now=$(spare)
      if [ "$now" -lt 2500 ]; then
        say "stopped for now, $now MB to spare"; short=1
        unit thaw; unit stop; break
      elif [ -z "$paused" ] && [ "$now" -lt 5000 ]; then
        say "paused, $now MB to spare"; unit freeze; paused=1
      elif [ -n "$paused" ] && [ "$now" -gt 8000 ]; then
        say "going on, $now MB to spare"; unit thaw; paused=
      fi
    done
    wait $run
    [ -n "$short" ] || break
  done
  # A build that somebody stopped has no such line, and is not a good one.
  grep -q "^mach exit 0$" "$RESULT" || { say "not finished"; exit 1; }
  say "done"; exit 0
fi
. "$HOME/anser/env-esr153.sh"
cd "$(readlink -f "$HOME/anser/src/gecko-esr153")" || exit 1  # one spelling of the path, also when ~/anser is a link
O="${ENGINE_APP:-anser}${ENGINE_ARCH:+-$ENGINE_ARCH}"; L="$HOME/anser/logs/build-esr153.log"
date
./mach --no-interactive build "$@" > "$L" 2>&1; s=$?
date; echo "mach exit $s"
grep -nE '(^| )(fatal )?error(\[E[0-9]+\])?:|undefined symbol|panicked at|\*\*\* \[|signal: 9' "$L" | cut -c1-260 | head -60
tail -4 "$L"; ls -la "obj-$O/dist/bin/${ENGINE_APP:-anser}" 2>/dev/null
"$HOME/.mozbuild/sccache/sccache" --stop-server > /dev/null 2>&1
exit $s
