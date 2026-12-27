#!/bin/sh
# tools/fetch.sh [-b BRANCH] [-d FOLDER] [NAME...]: clone what v32emu is built from, side by side: v32sim for the program, and for the IDE the
# compilers and v32ref. What is there already is left alone. BRANCH: that branch where there is one, else the repository's usual one;
# auto: for each its main, or dev as long as the version on main is older than what v32emu needs (the table below).
# FOLDER: where to (default: ..). NAME: only these (default: all, and v32sim only when the submodule v32sim/ is not
# there). An empty folder of a submodule (v32sim/ before `git submodule update --init`) is filled. Says which commit each is at.
set -e
here=$(cd "$(dirname "$0")/.." && pwd)
branch=; to=..
while getopts b:d: o; do case $o in b) branch=$OPTARG ;; d) to=$OPTARG ;; *) sed -n '2,6s/^# //p' "$0"; exit 2 ;; esac; done
shift $((OPTIND - 1))
# where each says its version, and the oldest that will do
needs() { case $1 in
    v32sim) echo inc/version.h 20261226 ;; v32as) echo inc/v32as.h 20261224 ;; v32cc) echo inc/v32cc.h 20261224 ;; v32lua) echo inc/v32lua.h 20261225 ;;
    v32cxx) echo inc/v32cxx.h 20261226 ;; v32opt) echo inc/v32opt.h 20261219 ;; v32ref) echo VERSION 20261224 ;; esac; }
choose() {                                             # -> main or dev, for auto
    [ -n "$(needs "$1")" ] || { echo main; return; }
    set -- "$1" $(needs "$1")
    v=$(curl -fsSL --retry 3 "https://raw.githubusercontent.com/wedge1020/$1/main/$2" | grep -E "VERSION|^20" | grep -oE '20[0-9]{6}-[a-z]+' | head -n 1 | cut -c1-8)
    if [ "${v:-0}" -ge "$3" ]; then echo main; else echo dev; fi
}
if [ $# -eq 0 ]; then
    set -- v32cc v32as v32lua v32csharp v32cxx V32BASIC v32opt v32ref
    [ -f "$here/v32sim/core/v32core.h" ] || set -- v32sim "$@"
fi
for n in "$@"; do
    if [ -d "$to/$n" ] && [ -z "$(ls -A "$to/$n" 2>/dev/null)" ]; then   # a submodule not checked out yet
        git -C "$to" submodule update --init -- "$n" 2>/dev/null || rmdir "$to/$n"
    fi
    if [ ! -d "$to/$n" ]; then
        url=https://github.com/wedge1020/$n
        b=$branch; [ "$b" != auto ] || b=$(choose "$n")
        if [ -n "$b" ] && git ls-remote --exit-code --heads "$url" "$b" >/dev/null 2>&1; then git clone -q --depth 1 -b "$b" "$url" "$to/$n"; else git clone -q --depth 1 "$url" "$to/$n"; fi
    fi
    printf '%-10s %s\n' "$n" "$(git -C "$to/$n" log -1 --format='%h %cs' 2>/dev/null || echo 'not a clone') $(git -C "$to/$n" rev-parse --abbrev-ref HEAD 2>/dev/null)"
done
