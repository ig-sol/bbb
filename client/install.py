"""Install Kotora classroom assets after BBB and the theme are in place."""
import gzip
import hashlib
import json
import os
import re
import sys
import tempfile
from pathlib import Path


def digest(data):
    return hashlib.sha256(data).hexdigest()


def write(path, data):
    if path.exists() and digest(path.read_bytes()) == digest(data):
        return
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as f:
        f.write(data)
        os.fchmod(f.fileno(), 0o644)
    os.replace(f.name, path)


def publish(path, data):
    write(path.with_name(path.name + '.gz'), gzip.compress(data, compresslevel=5, mtime=0))
    write(path, data)


def install(root, web, state):
    release = state / 'release'
    theme = state / 'theme'
    manifest = json.loads((release / 'manifest.json').read_text())
    for name, expected in manifest.items():
        if digest((release / name).read_bytes()) != expected:
            raise ValueError(f'Invalid release file: {name}')
    index = (release / 'index.html').read_text()
    for name in manifest:
        if name in ('index.html', 'vi.json', 'vi_VN.json'):
            continue
        data = (release / name).read_bytes()
        write(root / name, data)
        if name.endswith('.js.gz'):
            write(root / name[:-3], gzip.decompress(data))

    def asset(folder, stem, extension, data, separator='-'):
        filename = f'{stem}{separator}{digest(data)[:12]}.{extension}'
        write(folder / filename, data)
        return filename

    logo = asset(web, 'logo', 'png', (web / 'logo.png').read_bytes())
    css = (web / 'custom.css').read_text().replace('/logo.png', '/branding/' + logo)
    css = re.sub(r'^\[data-test=', ':root body [data-test=', css, flags=re.M)
    assets = {
        'custom-81963250fe23.css': asset(web, 'custom', 'css', css.encode()),
        'favicon-a9481e6116cf.ico': asset(web, 'favicon', 'ico', (web / 'favicon.ico').read_bytes()),
        'site-icon-a3709f371a94.png': asset(web, 'site-icon', 'png', (theme / 'site-icon.png').read_bytes()),
        'mobile-chat.13a15e859c9e.css': asset(root, 'mobile-chat', 'css', (theme / 'mobile-chat.css').read_bytes(), '.'),
        'presenter-pip.d64ce518a7d2.js': asset(root, 'presenter-pip', 'js', (theme / 'presenter-pip.js').read_bytes(), '.'),
        'f7c3ac6233c0': digest((web / 'external-media-fix.js').read_bytes())[:12],
    }
    for old, new in assets.items():
        if index.count(old) != 1:
            raise ValueError(f'Invalid HTML template: {old}')
        index = index.replace(old, new)

    for name in ('vi.json', 'vi_VN.json'):
        dest = root / 'locales' / name
        if name == 'vi.json' and not (state / 'previous-vi.json').exists():
            write(state / 'previous-vi.json', dest.read_bytes())
        messages = json.loads((release / name).read_text())
        if name == 'vi_VN.json':
            messages.update(json.loads((theme / 'locale-overrides.json').read_text()))
        publish(dest, (json.dumps(messages, ensure_ascii=False, indent=2) + '\n').encode())
    publish(root / 'index.html', index.encode())


if __name__ == '__main__':
    install(*map(Path, sys.argv[1:]))
