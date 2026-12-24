#!/bin/sh
# start.sh BIOS PROGRAM...: does the desktop program start and go on? With SDL's drivers that need no screen and no sound card, and files of its own. Four seconds
bios=$1; shift
T=$(mktemp -d "${TMPDIR:-/tmp}/v32emu-start.XXXXXX") || exit 2
trap 'rm -rf "$T"' EXIT
here=$(cd "$(dirname "$0")" && pwd)
cp "$bios" "$T/bios.v32" && cp "$here/smoke/smoke.v32" "$T/smoke.v32" || exit 2
unset V32BIOS
SDL_VIDEO_DRIVER=dummy SDL_VIDEODRIVER=dummy SDL_AUDIO_DRIVER=dummy SDL_AUDIODRIVER=dummy V32EMU_HOME="$T" V32EMU_LANG=en "$@" -B "$T/bios.v32" "$T/smoke.v32" > "$T/said" 2>&1 &
p=$!
sleep 4
if kill -0 $p 2>/dev/null; then ok=1; kill $p 2>/dev/null; else ok=0; fi
wait $p 2>/dev/null; status=$?
if [ $ok = 1 ] && [ -s "$T/cards/smoke.memc" ]; then echo "start: it runs, and made its memory card"; else echo "start: it ended by itself (status $status), or made no memory card"; head -n 10 "$T/said"; ls "$T"; exit 1; fi
