#!/usr/bin/env bash
set -euo pipefail

root=$(cd "$(dirname "$0")/.." && pwd)
[[ $EUID == 0 ]] || { echo "Run as root" >&2; exit 1; }
[[ $# == 0 || ( $# == 1 && $1 == --no-restart ) ]] || exit 2
version=$(dpkg-query -W -f='${Version}' bbb-html5)
[[ ${version#*:} == 3.0-* ]] || { echo "Expected bbb-html5 3.0, found $version" >&2; exit 1; }
yq --version | grep -Eq 'version v?4\.' || { echo "Install mikefarah/yq v4" >&2; exit 1; }
BBB_CLASSROOM_RELEASE=$(realpath "${BBB_CLASSROOM_RELEASE:-$root/client/release}")
export BBB_CLASSROOM_RELEASE
[[ -s "$BBB_CLASSROOM_RELEASE/manifest.json" ]] || exit 1
cd /etc/bigbluebutton
for file in html5-index-no-cache.nginx prejoin-lms.nginx; do
    if [[ -e nginx/$file ]] && ! cmp -s "nginx/$file" "$root/config/$file"; then
        echo "Existing nginx/$file differs. Review before installing." >&2
        exit 1
    fi
done
backup=$(mktemp -d /var/backups/kotora-bbb.XXXXXXXX)
echo "Configuration backup: $backup"
cp -a /etc/bigbluebutton "$backup/"
for file in html5-index-no-cache.nginx prejoin-lms.nginx; do
    if [[ ! -e nginx/$file ]]; then
        install -m 0644 "$root/config/$file" "nginx/$file"
        install -d edura-theme
        touch "edura-theme/added-$file"
    fi
done
touch bbb-web.properties bbb-html5.yml
if [[ ! -s bbb-html5.yml ]]; then echo '{}' > bbb-html5.yml; fi
for setting in meetingExpireIfNoUserJoinedInMinutes=10 meetingExpireWhenLastUserLeftInMinutes=5 maxUserConcurrentAccesses=1; do
    if ! grep -q "^${setting%=*}=" bbb-web.properties; then
        printf '\n%s\n' "$setting" >> bbb-web.properties
    fi
done
yq eval-all 'select(fileIndex == 0) * select(fileIndex == 1)' "$root/config/classroom.yml" bbb-html5.yml > "$backup/merged.yml"
install -m 0644 "$backup/merged.yml" bbb-html5.yml
exec bash "$root/scripts/apply-theme.sh" "$@"
