"""Package webpack's two targets for the classroom installer."""
import gzip
import hashlib
import json
import re
import shutil
import sys
from pathlib import Path


def manifest(directory):
    entries = {p.name: hashlib.sha256(p.read_bytes()).hexdigest()
               for p in sorted(directory.iterdir()) if p.name != 'manifest.json'}
    (directory / 'manifest.json').write_text(json.dumps(entries, indent=2) + '\n')


def package(dist, out):
    out.mkdir(parents=True, exist_ok=False)
    bundle, = [p for p in dist.glob('bundle.*.js') if p.name != 'bundle.safari.js']
    version = bundle.name.split('.')[1]
    for src, name in [(bundle, bundle.name), (dist / 'bundle.safari.js', f'bundle.{version}.safari.js')]:
        (out / (name + '.gz')).write_bytes(gzip.compress(src.read_bytes(), mtime=0))
    for pattern in ['*.bundle.*.js', '*.LICENSE.txt', '*.woff*', 'locales/vi.json', 'locales/vi_VN.json']:
        for path in dist.glob(pattern):
            if not path.name.endswith('.gz'):
                shutil.copyfile(path, out / path.name)
    template = Path(__file__).parent / 'release/index.html'
    html, count = re.subn(r"var bundleHash = '[0-9a-f]+';", f"var bundleHash = '{version}';", template.read_text())
    assert count == 1
    (out / 'index.html').write_text(html)
    manifest(out)


if __name__ == '__main__':
    package(*map(Path, sys.argv[1:]))
