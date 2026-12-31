#!/usr/bin/env bash
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cd "$tmp"
mkdir -p scripts mock etc/bigbluebutton/{bbb-conf,nginx} var/backups
client="$tmp/usr/share/bigbluebutton/html5-client"
player="$tmp/var/bigbluebutton/playback/presentation/2.3"
mkdir -p "$client/locales" "$player"
ln -s "$root"/{config,theme,client,plugins-release} .
for script in apply-theme install-classroom remove-theme; do
    sed -E "s@/(etc/bigbluebutton|var/www|var/backups|var/bigbluebutton|usr/share/bigbluebutton)@$tmp/\1@g; s/\\\$\\{EUID\\}/0/g; s/\\\$EUID/0/g" "$root/scripts/$script.sh" > "scripts/$script.sh"
done
printf '#!/bin/sh\necho 1:3.0-1677\n' > mock/dpkg-query
printf '#!/bin/sh\nexit 1\n' > mock/systemctl
printf '#!/bin/sh\nexit 0\n' > mock/nginx
printf '#!/bin/sh\necho URL: https://bbb.example.org/bigbluebutton/api\n' > mock/bbb-conf
chmod +x mock/*
export PATH="$tmp/mock:$PATH"
echo '<html><head><title>BBB</title></head></html>' | tee "$player/index.html" > "$client/index.html"
echo '{}' > "$player/manifest.json"
for lang in vi vi_VN; do echo '{}' > "$client/locales/$lang.json"; done
echo 'public: {media: {wsUrl: "wss://bbb.example.org/test"}}' > etc/bigbluebutton/bbb-html5.yml
echo 'securitySalt=example' > etc/bigbluebutton/bbb-web.properties
echo 'pluginManifests=[{"url":"https://other.example.org/manifest.json"}]' >> etc/bigbluebutton/bbb-web.properties
for script in scripts/install-classroom.sh etc/bigbluebutton/edura-theme/apply-theme.sh; do
    bash "$script" --no-restart
    gzip -dc "$client/index.html.gz" | cmp - "$client/index.html"
    grep -q 'wss://bbb.example.org/test' etc/bigbluebutton/bbb-html5.yml
    grep -q 'pushToTalkEnabled: true' etc/bigbluebutton/bbb-html5.yml
    grep -q '^securitySalt=example$' etc/bigbluebutton/bbb-web.properties
    grep -q 'https://bbb.example.org/branding/slide-1.png' etc/bigbluebutton/bbb-web.properties
    grep -q '^pluginManifests=.*https://other.example.org/manifest.json' etc/bigbluebutton/bbb-web.properties
    grep -q '^pluginManifests=.*https://bbb.example.org/plugins/screenshare-annotation/manifest.json' etc/bigbluebutton/bbb-web.properties
    plugin_manifest="$tmp/var/www/bigbluebutton-default/assets/plugins/screenshare-annotation/manifest.json"
    test -f "$plugin_manifest"
    entrypoint=$(jq -r '.javascriptEntrypointUrl' "$plugin_manifest")
    [[ "$entrypoint" == https://bbb.example.org/plugins/screenshare-annotation/KotoraScreenshareAnnotation-*.js ]]
    plugin_js="$tmp/var/www/bigbluebutton-default/assets/plugins/screenshare-annotation/${entrypoint##*/}"
    test -f "$plugin_js"
    gzip -dc "${plugin_js}.gz" | cmp - "$plugin_js"
    test "$(grep -c kotora-playback-enhancements "$player/index.html")" = 1
    for lang in vi vi_VN; do
        gzip -dc "$client/locales/$lang.json.gz" | jq -e '."app.chat.titlePublic" == "Chat công khai" and ."app.chat.inputPlaceholder" == "Nhập tin nhắn…"' >/dev/null
    done
    if [[ -z "${BBB_CLASSROOM_RELEASE:-}" ]]; then
        cmp "$root/client/release/index.html" "$client/index.html"
    fi
    python3 - "$client" "$tmp/var/www/bigbluebutton-default/site" <<'PY'
import re, sys
from pathlib import Path
root, web = map(Path, sys.argv[1:])
index = (root / 'index.html').read_text()
for folder, path in [('branding', web), ('html5client', root)]:
    for filename in re.findall('/' + folder + '/([^"?]+)', index):
        assert (path / filename).is_file(), filename
version = re.search(r"var bundleHash = '([a-f0-9]+)'", index)[1]
for suffix in ['.js', '.safari.js']:
    bundle = (root / ('bundle.' + version + suffix)).read_bytes()
    for marker in [b'bbb.prejoin.pending', b'mobileClassroomControls', b'0886026996', b'kotora=']:
        assert marker in bundle, marker
PY
done
# Verify canary opt-out preserves static plugin files while removing global registration and persists across hook runs.
ENABLE_SCREENSHARE_ANNOTATION=false bash scripts/apply-theme.sh --no-restart
bash etc/bigbluebutton/edura-theme/apply-theme.sh --no-restart
grep -q '^pluginManifests=\[{"url":"https://other.example.org/manifest.json"}\]$' etc/bigbluebutton/bbb-web.properties
test -f "$tmp/var/www/bigbluebutton-default/assets/plugins/screenshare-annotation/manifest.json"

bash scripts/remove-theme.sh --no-restart
grep -q '<title>BBB</title>' "$client/index.html"
grep -q '^{}$' "$client/locales/vi.json"
grep -q '^pluginManifests=\[{"url":"https://other.example.org/manifest.json"}\]$' etc/bigbluebutton/bbb-web.properties
test ! -d "$tmp/var/www/bigbluebutton-default/assets/plugins/screenshare-annotation"
test ! -f etc/bigbluebutton/nginx/prejoin-lms.nginx
echo 'Classroom installation, reapplication and removal OK'
