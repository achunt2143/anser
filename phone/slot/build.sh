#!/bin/sh
# Builds anser-slot for the phone and tries it on copies of its partition table.
set -e; cd "$(dirname "$0")"; W=../image/work
"$HOME/.mozbuild/clang/bin/clang" --target=aarch64-linux-gnu --sysroot="$HOME/.mozbuild/sysroot-trixie-aarch64" -fuse-ld=lld -O2 -Wall -Wextra -s -o $W/anser-slot anser-slot.c
cc -O2 -Wall -Wextra -fsanitize=address,undefined -o $W/anser-slot-pc anser-slot.c
"$HOME/.mozbuild/clang/bin/clang" --target=aarch64-linux-gnu --sysroot="$HOME/.mozbuild/sysroot-trixie-aarch64" -fuse-ld=lld -O2 -Wall -Wextra -s -o $W/anser-sensors ../image/anser-sensors.c -lm
"$HOME/.mozbuild/clang/bin/clang" --target=aarch64-linux-gnu --sysroot="$HOME/.mozbuild/sysroot-trixie-aarch64" -fuse-ld=lld -O2 -Wall -Wextra -s -static -o $W/anser-memory ../image/anser-memory.c
python3 test.py $W/anser-slot-pc $W/vm/gpt-head.bin $W/vm/gpt-tail.bin
