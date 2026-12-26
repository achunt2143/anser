#!/bin/bash
# Build the background service (api-daemon) for ARM phones.
# Log: ~/anser/logs/daemon-arm64.log
T=aarch64-unknown-linux-gnu; S="$HOME/.mozbuild/sysroot-trixie-aarch64"; C="$HOME/.mozbuild/clang/bin"
B="$HOME/anser/phone/bin"; mkdir -p "$B"
for x in clang clang++; do printf '#!/bin/sh\nexec "%s/%s" --target=aarch64-linux-gnu --sysroot="%s" -fuse-ld=lld "$@"\n' "$C" $x "$S" > "$B/arm64-$x"; chmod +x "$B/arm64-$x"; done
export CC_aarch64_unknown_linux_gnu="$B/arm64-clang" CXX_aarch64_unknown_linux_gnu="$B/arm64-clang++" AR_aarch64_unknown_linux_gnu="$C/llvm-ar"
export CARGO_TARGET_AARCH64_UNKNOWN_LINUX_GNU_LINKER="$B/arm64-clang"
export PKG_CONFIG_ALLOW_CROSS=1 PKG_CONFIG_SYSROOT_DIR="$S" PKG_CONFIG_LIBDIR="$S/usr/lib/aarch64-linux-gnu/pkgconfig:$S/usr/share/pkgconfig"
export OPENSSL_LIB_DIR="$S/usr/lib/aarch64-linux-gnu" OPENSSL_INCLUDE_DIR="$S/usr/include"
export BINDGEN_EXTRA_CLANG_ARGS_aarch64_unknown_linux_gnu="--target=aarch64-linux-gnu --sysroot=$S" LIBCLANG_PATH="$HOME/.mozbuild/clang/lib"
cd "$HOME/anser/src/api-daemon" || exit 1; date
CARGO_BUILD_JOBS="${JOBS:-3}" nice -n 8 cargo +1.75.0 build --release --locked --target $T -p daemon > "$HOME/anser/logs/daemon-arm64.log" 2>&1; s=$?; date
echo "exit $s"; tail -n 20 "$HOME/anser/logs/daemon-arm64.log"; ls -la target/$T/release/api-daemon; exit $s
