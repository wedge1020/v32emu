#!/bin/sh
# tools/release-upload.sh [ZIP...], by `make release-upload [FILES=...]`: put packages into the release v<VERSION> on GitHub (a draft too), and their checksums into its
# SHA256SUMS.txt. Without ZIP: this version's in build/dist, but for the web pages. Files of the same name there are replaced. Asks before it does anything; YES=1: does not.
# Needs GitHub's program: https://cli.github.com, `gh auth login` once.
set -e
cd "$(dirname "$0")/.."
V=$(sed -n 's/^#define VERSION "\(.*\)".*/\1/p' host/version.h | head -n 1) REPO=${REPO:-wedge1020/v32emu}
command -v gh >/dev/null || { echo "release-upload: gh is needed (brew install gh; gh auth login). Without it: the release's page, Edit, and the zip and its line in SHA256SUMS.txt by hand"; exit 1; }
if [ $# = 0 ]; then
    for z in build/dist/v32emu-"$V"-*.zip; do case $z in *-web.zip) ;; *) [ ! -f "$z" ] || set -- "$@" "$z" ;; esac; done
    [ $# -gt 0 ] || { echo "release-upload: no package of $V in build/dist. make release-build makes it"; exit 1; }
fi
for z in "$@"; do
    [ -f "$z" ] || { echo "release-upload: no $z. make release-build makes it"; exit 1; }
    case $(basename "$z") in *-test-*) echo "release-upload: $z is of a test run"; exit 1 ;; "v32emu-$V-"*) ;; *) echo "release-upload: $z is not of version $V"; exit 1 ;; esac
done
gh release view "v$V" -R "$REPO" >/dev/null || { echo "release-upload: $REPO has no release v$V. The workflow makes it (Actions, Generate Global Binaries, release)"; exit 1; }
echo "Into the release v$V of $REPO:"; for z in "$@"; do echo "    $z"; done
if [ -z "$YES" ]; then printf 'Go on? [y/N] '; read -r a; case $a in y|Y|yes) ;; *) exit 1 ;; esac; fi
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
gh release download "v$V" -R "$REPO" -p SHA256SUMS.txt -D "$T" 2>/dev/null || : > "$T/SHA256SUMS.txt"
for z in "$@"; do
    n=$(basename "$z")
    s=$( (sha256sum "$z" || shasum -a 256 "$z" || sha256 -q "$z") 2>/dev/null | cut -d' ' -f1)
    awk -v n="$n" '$2 != n && $2 != "*" n' "$T/SHA256SUMS.txt" > "$T/x"; mv "$T/x" "$T/SHA256SUMS.txt"
    printf '%s  %s\n' "$s" "$n" >> "$T/SHA256SUMS.txt"
done
sort -k2 -o "$T/SHA256SUMS.txt" "$T/SHA256SUMS.txt"
gh release upload "v$V" -R "$REPO" --clobber "$@" "$T/SHA256SUMS.txt"
cat "$T/SHA256SUMS.txt"
