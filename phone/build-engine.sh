#!/bin/bash
# Build the engine (Firefox ESR 153) for ARM phones, into obj-anser-arm64.
# Needs make-sysroot.sh once. Log: ~/anser/logs/build-esr153.log
ENGINE_ARCH=arm64 exec "$HOME/anser/build-esr153.sh" "$@"
