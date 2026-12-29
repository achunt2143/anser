#!/bin/bash
# Fetches the projects that Anser changes, each at one exact version, and puts
# Anser's patches on top. What is in src/ already is left as it is.
#   ./get-sources.sh                 the engine, the service and Rhea's look
#   ./get-sources.sh engine-esr153   only the engine, on Firefox ESR 153
#   ./get-sources.sh service         only the service
#   ./get-sources.sh packs           only Rhea's look, the pack that the apps are drawn with
#                                    (PACKS=<address or folder> takes it from there)
#   WITH_VELA=1 ./get-sources.sh engine-esr153   with the changes of Pyxis's engine, too,
#                                    on a branch "shared", if they are in engine-esr153/vela
#                                    (not part of this repository: see docs/pyxis.md)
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
  finish "$name" "$dir" "$part"
}

finish() { # name, folder, unfinished folder
  local name=$1 dir=$2 part=$3
  [ ! -d "$name/patches" ] || git -C "$part" -c user.name=Anser -c user.email=anser@localhost -c commit.gpgsign=false \
    am -q --whitespace=nowarn "$PWD/$name/patches/"*.patch || { echo "$name: a patch does not fit"; return 1; }
  if [ -n "$WITH_VELA" ] && [ "$name" = engine-esr153 ]; then
    [ -d "$name/vela" ] || { echo "$name: Vela's changes are not in $name/vela (docs/pyxis.md)"; return 1; }
    git -C "$part" checkout -q -B shared
    git -C "$part" -c user.name=Anser -c user.email=anser@localhost -c commit.gpgsign=false \
      am -q --whitespace=nowarn "$PWD/$name/vela/"*.patch || { echo "$name: Vela's changes do not fit"; return 1; }
  fi
  mv "$part" "$dir" && echo "$name: ready in $dir"
}

firefox() { # version, checksum
  local name=engine-esr153 dir=src/gecko-esr153 part=src/gecko-esr153.part
  local file=firefox-$1.source.tar.xz
  if [ -e "$dir" ]; then echo "$name: $dir is there already, left as it is"; return; fi
  mkdir -p "$part" || return 1
  if ! git -C "$part" rev-parse -q --verify base-esr153 >/dev/null 2>&1; then
    curl -fL -C - -o "src/$file" "https://archive.mozilla.org/pub/firefox/releases/$1/source/$file"
    echo "$2  src/$file" | sha256sum -c - || return 1
    tar -xf "src/$file" -C "$part" --strip-components=1 && git -C "$part" init -q || return 1
    git -C "$part" add -A -f . && git -C "$part" -c user.name=Anser -c user.email=anser@localhost \
      -c commit.gpgsign=false commit -q -m "Firefox $1, as released" || return 1
    git -C "$part" tag base-esr153
  fi
  git -C "$part" am --abort 2>/dev/null
  git -C "$part" checkout -q -f -B anser base-esr153 || return 1
  finish "$name" "$dir" "$part"
}

[ $# -gt 0 ] || set -- engine-esr153 service packs
for what; do
  case $what in
    service) get service api-daemon 258e11dafa1020acd5a92d3ae3563e566b685ef1 \
      https://github.com/capyloon/api-daemon;;
    packs) get packs duyo-packs 866f66d13bdadb74f2781bd6eb5785f273ea6bae \
      "${PACKS:-https://github.com/achunt2143/duyo-packs}";;
    engine-esr153) firefox 153.9.0esr \
      ddfc6ee6a3c1ee1af70630a09e1273325dfaec3de3ee42dd56e0c5397b04fd56;;
    *) echo "unknown: $what"; false;;
  esac || exit 1
done
