#!/usr/bin/env bash
set -euo pipefail

root=$(cd "$(dirname "$0")/.." && pwd)
base=$(cat "$root/client/upstream")
out=$(realpath -m "${1:-$root/build/classroom}")
[[ ! -e "$out" ]] || { echo "Output already exists: $out" >&2; exit 1; }
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cd "$work"
if [[ -n "${BBB_SOURCE:-}" ]]; then
    git -C "$BBB_SOURCE" archive "$base" bigbluebutton-html5 | tar xf -
else
    curl -fsSL --retry 3 "https://codeload.github.com/bigbluebutton/bigbluebutton/tar.gz/$base" |
        tar xz --strip-components=1 "bigbluebutton-$base/bigbluebutton-html5"
fi
git apply --check "$root/client/kotora.patch"
git apply "$root/client/kotora.patch"
cd bigbluebutton-html5
npm ci --no-audit --no-fund
npm run build -- --no-devtool
npm run build-safari -- --no-devtool
python3 "$root/client/package.py" dist "$out"
