#!/bin/bash
# Serve Rhea's apps and device services on http://*.localhost:8081
A="$HOME/anser"; mkdir -p "$A/run/daemon/cwd"; cd "$A/run/daemon/cwd" || exit 1
[ -e ../services ] || ln -s "$A/src/api-daemon/services" ../services
exec env RUST_LOG="${RUST_LOG:-warn}" "$A/src/api-daemon/target/release/api-daemon" "$A/run/daemon.toml"
