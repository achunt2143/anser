#!/bin/bash
# Build Rhea's apps and pack them into ~/anser/run/profile.
cd "$(dirname "$0")" || exit 1
mkdir -p ../logs
node build/rhea.js "${1:-*}" > ../logs/rhea-build.log 2>&1 || { tail -20 ../logs/rhea-build.log; exit 1; }
grep -iE '(^|\s)error[: ]' ../logs/rhea-build.log | head
node build/pack.mjs
