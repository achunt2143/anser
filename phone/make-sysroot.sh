#!/bin/bash
# Debian 13's ARM development files, for building the engine for phones.
# Goes to ~/.mozbuild/sysroot-trixie-aarch64; needs no root.
set -e
OUT="$HOME/.mozbuild/sysroot-trixie-aarch64"
KEYS=/usr/share/keyrings/debian-archive-keyring.gpg
W="$(mktemp -d)"; trap 'rm -rf "$W"' EXIT
mkdir -p "$W"/{etc/apt/{apt.conf.d,preferences.d,sources.list.d,trusted.gpg.d},state/lists/partial,cache/archives/partial,debs}
: > "$W/status"
echo "deb [arch=arm64 signed-by=$KEYS] https://deb.debian.org/debian trixie main" > "$W/etc/apt/sources.list"
cat > "$W/apt.conf" <<C
Dir "$W"; Dir::State "$W/state"; Dir::State::status "$W/status"; Dir::Cache "$W/cache"; Dir::Etc "$W/etc/apt";
APT::Architecture "arm64"; APT::Architectures { "arm64"; }; APT::Install-Recommends "false"; APT::Sandbox::User "";
Acquire::Languages "none"; Dir::Log "$W";
C
export APT_CONFIG="$W/apt.conf"
apt-get update -qq
PKGS="libc6-dev libstdc++-14-dev libgcc-14-dev linux-libc-dev libgtk-3-dev libasound2-dev libpulse-dev
 libdbus-1-dev libdbus-glib-1-dev libdrm-dev libgbm-dev libpci-dev libegl-dev libgles-dev libx11-xcb-dev
 libxt-dev libxtst-dev libxrandr-dev libxcursor-dev libpipewire-0.3-dev libssl-dev libudev-dev zlib1g-dev
 libsystemd-dev uuid-dev"
apt-get install -y --print-uris $PKGS | grep "^'" | tr -d "'" | awk '{print $1, $2, $4}' > "$W/uris"
echo "$(wc -l < "$W/uris") packages"
cut -d' ' -f1 "$W/uris" | (cd "$W/debs" && xargs -P 8 -n 6 curl -sSf --remote-name-all --retry 3)
# apt's list, which is signed, has each package's checksum.
while read -r url name sum; do
  echo "${sum#*:}  $W/debs/$(basename "$url")"; done < "$W/uris" > "$W/sums"
case "$(head -1 "$W/uris" | cut -d' ' -f3)" in SHA256:*) sha256sum -c --quiet "$W/sums";; SHA512:*) sha512sum -c --quiet "$W/sums";; MD5Sum:*) md5sum -c --quiet "$W/sums";; *) echo "no checksums"; exit 1;; esac
[ -e "$OUT" ] && { echo "$OUT exists, not touched"; exit 1; }
mkdir -p "$OUT.new/usr"/{bin,lib,sbin}; for d in bin lib sbin; do ln -s "usr/$d" "$OUT.new/$d"; done
for d in "$W"/debs/*.deb; do dpkg-deb --fsys-tarfile "$d" | tar -x -C "$OUT.new" --keep-directory-symlink --no-same-owner; done
# Absolute links would lead out of the folder.
find "$OUT.new" -type l -lname '/*' | while read -r l; do t="$(readlink "$l")"; ln -snf "$(realpath -m --relative-to="$(dirname "$l")" "$OUT.new$t")" "$l"; done
mv "$OUT.new" "$OUT"; du -sh "$OUT" | cut -f1
