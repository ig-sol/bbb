#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PLUGIN_SRC="${ROOT}/plugins/screenshare-annotation"
PLUGIN_OUT="${ROOT}/plugins-release/screenshare-annotation"

if [[ ! -f "${PLUGIN_SRC}/package.json" ]]; then
    echo "Missing plugin source directory: ${PLUGIN_SRC}" >&2
    exit 1
fi

cd "${PLUGIN_SRC}"
if [[ -f package-lock.json ]]; then
    npm ci --no-audit --no-fund
else
    npm install --no-audit --no-fund
fi

npm run typecheck
npm test
npm run build

rm -rf "${PLUGIN_OUT}"
mkdir -p "${PLUGIN_OUT}"
cp "${PLUGIN_SRC}/dist/KotoraScreenshareAnnotation.js" "${PLUGIN_OUT}/"
cp "${PLUGIN_SRC}/dist/manifest.json" "${PLUGIN_OUT}/"
if [[ -f "${PLUGIN_SRC}/dist/KotoraScreenshareAnnotation.js.LICENSE.txt" ]]; then
    cp "${PLUGIN_SRC}/dist/KotoraScreenshareAnnotation.js.LICENSE.txt" "${PLUGIN_OUT}/"
fi

python3 - "${PLUGIN_OUT}" <<'PY'
import hashlib
import json
import sys
from pathlib import Path

out_dir = Path(sys.argv[1])
checksums = {
    path.name: hashlib.sha256(path.read_bytes()).hexdigest()
    for path in sorted(out_dir.iterdir())
    if path.is_file() and path.name != "checksums.json"
}
(out_dir / "checksums.json").write_text(
    json.dumps(checksums, indent=2) + "\n",
    encoding="utf-8",
)
PY

printf 'Built screenshare-annotation plugin release in %s\n' "${PLUGIN_OUT}"
