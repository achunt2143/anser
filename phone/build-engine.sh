#!/bin/bash
# Build the engine for ARM phones. Log: ~/anser/logs/build-arm64.log
. "$HOME/anser/env.sh"; export MOZCONFIG="$HOME/anser/mozconfig-anser-arm64"
cd "$(readlink -f "$HOME/anser/src/gecko-b2g")" || exit 1
L="$HOME/anser/logs/build-arm64.log"; date
nice -n 5 ./mach --no-interactive "${@:-build}" > "$L" 2>&1; s=$?; date
echo "mach exit $s"; grep -nE '(^| )(fatal )?error(\[E[0-9]+\])?:|undefined symbol|panicked at|\*\*\* \[|^.*ERROR:' "$L" | cut -c1-260 | head -40; tail -4 "$L"
exit $s
