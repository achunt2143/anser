#!/bin/bash
# Build the Anser engine. Log: ~/anser/logs/build.log
. "$HOME/anser/env.sh"; cd "$(readlink -f "$HOME/anser/src/gecko-b2g")" || exit 1  # one spelling of the path, also when ~/anser is a link
mkdir -p "$HOME/anser/logs"; date; nice -n 5 ./mach --no-interactive build "$@" > "$HOME/anser/logs/build.log" 2>&1; s=$?; date
echo "mach exit $s"; grep -nE '(^| )(fatal )?error(\[E[0-9]+\])?:|undefined symbol|panicked at|\*\*\* \[' "$HOME/anser/logs/build.log" | cut -c1-260 | head -60
tail -4 "$HOME/anser/logs/build.log"; ls -la obj-anser/dist/bin/b2g 2>/dev/null
exit $s
