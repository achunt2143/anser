#!/bin/bash
# Fetches the two projects that Anser changes, each at one exact version, and puts
# Anser's patches on top. What is in src/ already is left as it is.
#   ./get-sources.sh [engine] [service]      both without a name
cd "$(dirname "$(readlink -f "$0")")" || exit 1

get() { # name, folder, version, address ...
  local name=$1 dir=src/$2 commit=$3 part=src/$2.part; shift 3
  if [ -e "$dir" ]; then echo "$name: $dir is there already, left as it is"; return; fi
  mkdir -p "$part" && git -C "$part" init -q || return 1
  # Only this version, not the years before it. Goes on after an interruption.
  if ! git -C "$part" cat-file -e "$commit^{commit}" 2>/dev/null; then
    for url; do
      echo "$name: fetching from $url"
      git -C "$part" fetch --depth 1 "$url" "$commit" && break
    done
  fi
  git -C "$part" cat-file -e "$commit^{commit}" 2>/dev/null || { echo "$name: could not be fetched"; return 1; }
  git -C "$part" am --abort 2>/dev/null
  git -C "$part" checkout -q -f -B anser "$commit" || return 1
  git -C "$part" -c user.name=Anser -c user.email=anser@localhost -c commit.gpgsign=false \
    am -q --whitespace=nowarn "$PWD/$name/patches/"*.patch || { echo "$name: a patch does not fit"; return 1; }
  mv "$part" "$dir" && echo "$name: ready in $dir"
}

[ $# -gt 0 ] || set -- engine service
for what; do
  case $what in
    engine) get engine gecko-b2g 01c461731c5d86c0e2c8ffef05f55e25092c0858 \
      https://github.com/capyloon/gecko-b2g https://github.com/achunt2143/gecko-b2g;;
    service) get service api-daemon 258e11dafa1020acd5a92d3ae3563e566b685ef1 \
      https://github.com/capyloon/api-daemon;;
    *) echo "unknown: $what"; false;;
  esac || exit 1
done
