#!/bin/sh
# tools/keep-dists.sh [FOLDER], by `make archive`: this version's packages out of build/dist into FOLDER (default: the one beside this one), before `make clean` deletes them.
# If `make web ide` has made pages that are in no package yet, that package is made first. An older package goes when the new one for the same system takes its place;
# those of which there is no new one stay, a release stays until the next release, and so does every other name.
set -e
cd "$(dirname "$0")/.."
MAKE=${MAKE:-make} TO=${1:-..}
V=$(sed -n 's/^#define VERSION "\(.*\)".*/\1/p' host/version.h | head -n 1)
[ -n "$V" ] || { echo "keep-dists: no version in host/version.h" >&2; exit 1; }
W=build/web Z=build/dist/v32emu-$V-web.zip
if [ -f $W/ide.js ] && [ -f $W/embed.js ] && { [ ! -f "$Z" ] || [ -n "$(find $W/ide.js $W/embed.js -newer "$Z")" ]; }; then
    if grep -q "\"$V\"" $W/embed.js && grep -q "\"v32emu\": \"$V\"" $W/ide.js; then $MAKE --no-print-directory dist-web >/dev/null
    else echo "note: the pages in $W are not of version $V: no web package is made of them"; fi
fi
for z in build/dist/v32emu-"$V"-*.zip; do
    [ -f "$z" ] || continue
    n=$(basename "$z"); t=${n#"v32emu-$V-"}               # web.zip, linux-arm64.zip...
    cp -p "$z" "$TO/$n.part" && mv "$TO/$n.part" "$TO/$n"
    echo "kept $TO/$n"
    for old in "$TO"/v32emu-[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]-*-"$t"; do
        o=$(basename "$old")
        [ -f "$old" ] && [ "$o" != "$n" ] || continue
        r=${o#v32emu-????????-}; r=${r%"-$t"}            # dev, release...: one word, or it is another system's (x-linux-arm64) or somebody's own name
        case $r in *[!a-z0-9]*|'') continue ;; esac
        case $r,$V in release,*-release) ;; release,*) continue ;; esac     # a -dev version does not push out a release
        rm -f "$old"; echo "removed $old"
    done
done
