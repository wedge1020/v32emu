#!/bin/sh
# tools/sdl3-fetch.sh FOLDER: SDL3's sources, from its releases, as FOLDER. The one place that says which SDL3 v32emu is released with.
set -e
V=3.4.22 SUM=60311d7eb782ba4db8dcf29c01c25e04071973a464a31dd96016dcdbe3ec9427
[ "$1" = --version ] && { echo $V; exit; }
[ -n "$1" ] || { echo "sdl3-fetch.sh FOLDER"; exit 2; }
command -v curl >/dev/null || { echo "sdl3-fetch.sh: curl is needed, and is not here"; exit 1; }
mkdir -p "$1"
curl -fsSL -o "$1/sdl.tar.gz" "https://github.com/libsdl-org/SDL/releases/download/release-$V/SDL3-$V.tar.gz"
GOT=$( (sha256sum "$1/sdl.tar.gz" || shasum -a 256 "$1/sdl.tar.gz" || sha256 -q "$1/sdl.tar.gz") 2>/dev/null | cut -d' ' -f1)
[ "$GOT" = "$SUM" ] || { echo "sdl3-fetch.sh: what came is not SDL3-$V.tar.gz as it was released"; exit 1; }
(cd "$1" && gzip -dc sdl.tar.gz | tar xf - && mv SDL3-$V/* . && rm -rf SDL3-$V sdl.tar.gz)
