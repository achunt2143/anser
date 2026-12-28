#!/bin/bash
# Build Rhea's apps and pack them into ~/anser/run/profile.
cd "$(dirname "$0")" || exit 1
mkdir -p ../logs
node build/rhea.js "${1:-*}" > ../logs/rhea-build.log 2>&1 || { tail -20 ../logs/rhea-build.log; exit 1; }
grep -iE '(^|\s)error[: ]' ../logs/rhea-build.log | head
# The apps written with Duyo. Without Duyo, Gaia's of the same name are packed.
if [ -e ../src/duyo-packs ]; then node duyo/build.mjs || exit 1
else echo "The Rhea pack is not in src/duyo-packs: Gaia's apps instead (see docs/duyo.md)"; rm -rf duyo/out; fi
node build/pack.mjs
