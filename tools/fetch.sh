#!/bin/sh
# tools/fetch.sh [-b BRANCH] [-d FOLDER] [NAME...]: clone what v32emu is built from, side by side: v32sim for the program, and for the IDE the
# compilers and v32ref. What is there already is left alone. BRANCH: that branch where there is one, else the repository's usual one;
# auto: main, or dev as long as v32sim's main has no core/.
# FOLDER: where to (default: ..). NAME: only these (default: all). Says which commit each is at.
set -e
branch=; to=..
while getopts b:d: o; do case $o in b) branch=$OPTARG ;; d) to=$OPTARG ;; *) sed -n '2,6s/^# //p' "$0"; exit 2 ;; esac; done
shift $((OPTIND - 1))
if [ "$branch" = auto ]; then
    if curl -fsIo /dev/null https://raw.githubusercontent.com/wedge1020/v32sim/main/core/v32core.h; then branch=main; else branch=dev; fi
fi
[ $# -gt 0 ] || set -- v32sim v32cc v32as v32lua v32cs v32cxx V32BASIC v32opt v32ref
for n in "$@"; do
    if [ ! -d "$to/$n" ]; then
        url=https://github.com/wedge1020/$n
        if [ -n "$branch" ] && git ls-remote --exit-code --heads "$url" "$branch" >/dev/null 2>&1; then git clone -q --depth 1 -b "$branch" "$url" "$to/$n"; else git clone -q --depth 1 "$url" "$to/$n"; fi
    fi
    printf '%-10s %s\n' "$n" "$(git -C "$to/$n" log -1 --format='%h %cs' 2>/dev/null || echo 'not a clone') $(git -C "$to/$n" rev-parse --abbrev-ref HEAD 2>/dev/null)"
done
