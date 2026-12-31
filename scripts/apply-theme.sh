#!/usr/bin/env bash

set -Eeuo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
readonly SCRIPT_DIR
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
readonly REPO_ROOT
readonly INSTALL_ROOT="/etc/bigbluebutton/edura-theme"
readonly INSTALLED_THEME_DIR="${INSTALL_ROOT}/theme"
readonly INSTALLED_PLUGINS_DIR="${INSTALL_ROOT}/plugins"
readonly WEB_ROOT="/var/www/bigbluebutton-default/site"
readonly PLUGINS_WEB_ROOT="/var/www/bigbluebutton-default/assets/plugins"
readonly HTML5_CONFIG="/etc/bigbluebutton/bbb-html5.yml"
readonly WEB_CONFIG="/etc/bigbluebutton/bbb-web.properties"
readonly LOCALE_FILE="/usr/share/bigbluebutton/html5-client/locales/vi_VN.json"
readonly LOCALE_GZIP="${LOCALE_FILE}.gz"
readonly HTML5_INDEX="/usr/share/bigbluebutton/html5-client/index.html"
readonly HTML5_INDEX_GZIP="${HTML5_INDEX}.gz"
readonly NGINX_CONFIG="/etc/bigbluebutton/nginx/edura-branding.nginx"
readonly APPLY_CONFIG="/etc/bigbluebutton/bbb-conf/apply-config.sh"
readonly STATE_FILE="${INSTALL_ROOT}/previous-config.json"
readonly DEFAULT_PRESENTATION_STATE="${INSTALL_ROOT}/previous-default-presentation.json"
readonly PLUGIN_MANIFESTS_STATE="${INSTALL_ROOT}/previous-plugin-manifests.json"
readonly ANNOTATION_ENABLED_STATE="${INSTALL_ROOT}/screenshare-annotation.enabled"
readonly PLAYBACK_ROOT="/var/bigbluebutton/playback/presentation/2.3"
readonly PLAYBACK_INDEX="${PLAYBACK_ROOT}/index.html"
readonly PLAYBACK_STATE="${INSTALL_ROOT}/previous-playback.json"
readonly LOCALE_STATE="${INSTALL_ROOT}/previous-vi_VN.json"
readonly LOCALE_GZIP_STATE="${INSTALL_ROOT}/previous-vi_VN.json.gz"
readonly HTML5_INDEX_STATE="${INSTALL_ROOT}/previous-html5-index.html"
readonly HTML5_INDEX_GZIP_STATE="${INSTALL_ROOT}/previous-html5-index.html.gz"
readonly MARKER_START="# BEGIN EDURA BBB THEME"
readonly MARKER_END="# END EDURA BBB THEME"

if [[ "${SCRIPT_DIR}" == "${INSTALL_ROOT}" ]]; then
    readonly SOURCE_THEME_DIR="${INSTALLED_THEME_DIR}"
    readonly SOURCE_PLUGINS_DIR="${INSTALLED_PLUGINS_DIR}"
    readonly RUNNING_INSTALLED=true
else
    readonly SOURCE_THEME_DIR="${REPO_ROOT}/theme"
    readonly SOURCE_PLUGINS_DIR="${REPO_ROOT}/plugins-release"
    readonly RUNNING_INSTALLED=false
fi

NO_RESTART=false

if [[ "${1:-}" == "--no-restart" ]]; then
    NO_RESTART=true
elif [[ $# -gt 0 ]]; then
    printf 'Unknown option: %s\n' "$1" >&2
    exit 2
fi

fail() {
    printf 'Error: %s\n' "$1" >&2
    exit 1
}

require_command() {
    command -v "$1" >/dev/null 2>&1 || fail "Required command not found: $1"
}

read_branding_value() {
    local filter="$1"

    jq -er "${filter} | select(type == \"string\" and length > 0)" \
        "${INSTALLED_THEME_DIR}/branding.json"
}

resolve_bbb_domain() {
    local secret_output
    local api_url

    if [[ -n "${BBB_DOMAIN:-}" ]]; then
        printf '%s\n' "${BBB_DOMAIN}"
        return
    fi

    secret_output="$(bbb-conf --secret 2>/dev/null)"
    api_url="$(awk '/^[[:space:]]*URL:/ {print $2; exit}' <<<"${secret_output}")"

    python3 - "${api_url}" <<'PY'
import sys
from urllib.parse import urlparse

hostname = urlparse(sys.argv[1]).hostname
if not hostname:
    raise SystemExit(1)

print(hostname)
PY
}

render_stylesheet() {
    local template_file="$1"
    local output_file="$2"

    env \
    PRIMARY_COLOR="${PRIMARY_COLOR}" \
    SECONDARY_COLOR="${SECONDARY_COLOR}" \
    BACKGROUND_COLOR="${BACKGROUND_COLOR}" \
    TEXT_COLOR="${TEXT_COLOR}" \
    HOTLINE="${HOTLINE}" \
    SUPPORT_EMAIL="${SUPPORT_EMAIL}" \
    LOGO_URL="/branding/logo.png?v=$(sha256sum "${INSTALLED_THEME_DIR}/logo.png" | cut -c1-12)" \
    python3 - "${template_file}" "${output_file}" <<'PY'
import os
import sys
from pathlib import Path

template = Path(sys.argv[1]).read_text(encoding="utf-8")


def css_string(value):
    return value.replace("\\", "\\\\").replace('"', '\\"')


replacements = {
    "{{LOGO_URL}}": os.environ["LOGO_URL"],
    "{{PRIMARY_COLOR}}": os.environ["PRIMARY_COLOR"],
    "{{SECONDARY_COLOR}}": os.environ["SECONDARY_COLOR"],
    "{{BACKGROUND_COLOR}}": os.environ["BACKGROUND_COLOR"],
    "{{TEXT_COLOR}}": os.environ["TEXT_COLOR"],
    "{{HOTLINE}}": css_string(os.environ["HOTLINE"]),
    "{{SUPPORT_EMAIL}}": css_string(os.environ["SUPPORT_EMAIL"]),
}

for placeholder, value in replacements.items():
    template = template.replace(placeholder, value)

if "{{" in template or "}}" in template:
    raise SystemExit("Unresolved stylesheet placeholder.")

Path(sys.argv[2]).write_text(template, encoding="utf-8")
PY
}

capture_previous_playback() {
    [[ -f "${PLAYBACK_STATE}" || ! -f "${PLAYBACK_INDEX}" ]] && return

    python3 - "${PLAYBACK_INDEX}" "${PLAYBACK_STATE}" <<'PY'
import json
import sys
from html.parser import HTMLParser
from pathlib import Path


class PlaybackHeadParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.favicon = None
        self.in_title = False
        self.stylesheet = None
        self.title = ""

    def handle_starttag(self, tag, attrs):
        attributes = dict(attrs)
        if tag == "title":
            self.in_title = True
        elif tag == "link" and attributes.get("rel") == "icon":
            self.favicon = attributes.get("href")
        elif tag == "link" and (
            attributes.get("id") == "edura-playback-theme"
            or attributes.get("href", "").endswith("/styles/edura-playback.css")
        ):
            self.stylesheet = attributes.get("href")

    def handle_endtag(self, tag):
        if tag == "title":
            self.in_title = False

    def handle_data(self, data):
        if self.in_title:
            self.title += data


parser = PlaybackHeadParser()
parser.feed(Path(sys.argv[1]).read_text(encoding="utf-8"))
state = {
    "title": parser.title,
    "favicon": parser.favicon,
    "stylesheet": parser.stylesheet,
}
Path(sys.argv[2]).write_text(
    json.dumps(state, ensure_ascii=False, indent=2) + "\n",
    encoding="utf-8",
)
PY
}

update_playback_page() {
    [[ -f "${PLAYBACK_INDEX}" ]] || return

    env \
    PLAYBACK_TITLE="${CENTER_NAME} - Xem lại bài giảng" \
    PLAYBACK_STYLE_URL="${PLAYBACK_STYLE_URL}" \
    PLAYBACK_SCRIPT_URL="${PLAYBACK_SCRIPT_URL}" \
    PLAYBACK_LOGO_URL="/branding/logo.png?v=$(sha256sum "${INSTALLED_THEME_DIR}/logo.png" | cut -c1-12)" \
    PLAYBACK_ICON_URL="/branding/favicon.ico?v=$(sha256sum "${INSTALLED_THEME_DIR}/favicon.ico" | cut -c1-12)" \
    python3 - "${PLAYBACK_INDEX}" <<'PY'
import os
import json
import re
import sys
from html import escape
from pathlib import Path

path = Path(sys.argv[1])
content = path.read_text(encoding="utf-8")
title = escape(os.environ["PLAYBACK_TITLE"])
content = re.sub(r'<html\b[^>]*>', '<html lang="vi">', content, count=1, flags=re.IGNORECASE)
content = re.sub(r'<meta\b(?=[^>]*name="description")[^>]*>', '<meta name="description" content="Xem lại bài giảng Kotora">', content, count=1, flags=re.IGNORECASE)
stylesheet = escape(os.environ["PLAYBACK_STYLE_URL"], quote=True)

content = re.sub(
    r"<title>.*?</title>",
    f"<title>{title}</title>",
    content,
    count=1,
    flags=re.DOTALL | re.IGNORECASE,
)
content = re.sub(
    r'<link\b(?=[^>]*\brel=["\']icon["\'])[^>]*>',
    f'<link rel="icon" href="{escape(os.environ["PLAYBACK_ICON_URL"], quote=True)}">',
    content,
    count=1,
    flags=re.IGNORECASE,
)
content = re.sub(
    r'[ \t\r\n]*<link\b(?=[^>]*\bid=["\']edura-playback-theme["\'])[^>]*>',
    "",
    content,
    flags=re.IGNORECASE,
)
content = re.sub(
    r'[ \t\r\n]*<link\b(?=[^>]*\bhref=["\'][^"\']*/styles/edura-playback\.css["\'])[^>]*>',
    "",
    content,
    flags=re.IGNORECASE,
)
content = re.sub(
    r'<script\b(?=[^>]*\bid=["\']kotora-playback-enhancements["\'])[^>]*>.*?</script>',
    "", content, flags=re.IGNORECASE | re.DOTALL,
)
script_link = (
    f'<script id="kotora-playback-enhancements" defer src="{escape(os.environ["PLAYBACK_SCRIPT_URL"], quote=True)}" '
    f'data-logo="{escape(os.environ["PLAYBACK_LOGO_URL"], quote=True)}"></script>'
)
theme_link = (
    f'<link id="edura-playback-theme" rel="stylesheet" href="{stylesheet}">'
)
content = re.sub(
    r"</head>",
    f"\n{theme_link}\n{script_link}\n</head>",
    content,
    count=1,
    flags=re.IGNORECASE,
)
path.write_text(content, encoding="utf-8")
manifest = path.with_name("manifest.json")
if manifest.exists():
    data = json.loads(manifest.read_text(encoding="utf-8"))
    data.update(short_name="Kotora", name=os.environ["PLAYBACK_TITLE"])
    data["icons"] = [{"src": os.environ["PLAYBACK_ICON_URL"], "sizes": "16x16 32x32 48x48 64x64", "type": "image/x-icon"}]
    manifest.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
PY
}

update_web_properties() {
    env \
    CENTER_NAME="${CENTER_NAME}" \
    HOTLINE="${HOTLINE}" \
    SUPPORT_EMAIL="${SUPPORT_EMAIL}" \
    DEFAULT_PRESENTATION_URL="${DEFAULT_PRESENTATION_URL}" \
    python3 - "${WEB_CONFIG}" <<'PY'
import os
import sys
from html import escape
from pathlib import Path

path = Path(sys.argv[1])
lines = path.read_text(encoding="utf-8").splitlines() if path.exists() else []


def java_escape(value):
    return "".join(
        f"\\u{ord(character):04x}" if ord(character) > 127 else character
        for character in value
    )


values = {
    "beans.presentationService.defaultUploadedPresentation": (
        os.environ["DEFAULT_PRESENTATION_URL"]
    ),
    "defaultWelcomeMessage": java_escape(
        f"Chào mừng bạn đến với lớp học trực tuyến của "
        f"<b>{escape(os.environ['CENTER_NAME'])}</b>."
    ),
    "defaultWelcomeMessageFooter": java_escape(
        f"Hỗ trợ kỹ thuật: Hotline <b>{escape(os.environ['HOTLINE'])}</b> | "
        f"Email <b>{escape(os.environ['SUPPORT_EMAIL'])}</b>."
    ),
}

seen = set()
updated = []
for line in lines:
    key = line.split("=", 1)[0]
    if key in values:
        updated.append(f"{key}={values[key]}")
        seen.add(key)
    else:
        updated.append(line)

for key, value in values.items():
    if key not in seen:
        updated.append(f"{key}={value}")

path.write_text("\n".join(updated) + "\n", encoding="utf-8")
PY
}

capture_previous_plugin_manifests() {
    [[ -f "${PLUGIN_MANIFESTS_STATE}" ]] && return

    python3 - "${WEB_CONFIG}" "${PLUGIN_MANIFESTS_STATE}" <<'PY'
import json
import sys
from pathlib import Path

key = "pluginManifests"
path = Path(sys.argv[1])
lines = path.read_text(encoding="utf-8").splitlines() if path.exists() else []
value = None

for line in lines:
    current_key, separator, current_value = line.partition("=")
    if separator and current_key == key:
        value = current_value

state = {
    "present": value is not None,
    "value": value,
}
Path(sys.argv[2]).write_text(
    json.dumps(state, ensure_ascii=False, indent=2) + "\n",
    encoding="utf-8",
)
PY
}

install_screenshare_annotation_plugin() {
    local plugin_src="${INSTALLED_PLUGINS_DIR}/screenshare-annotation"
    local plugin_web_dir="${PLUGINS_WEB_ROOT}/screenshare-annotation"
    local enabled="true"

    [[ -f "${plugin_src}/KotoraScreenshareAnnotation.js" && -f "${plugin_src}/manifest.json" ]] || return 0

    if [[ -n "${ENABLE_SCREENSHARE_ANNOTATION:-}" ]]; then
        enabled="${ENABLE_SCREENSHARE_ANNOTATION}"
    elif [[ -f "${ANNOTATION_ENABLED_STATE}" ]]; then
        enabled="$(tr -d '[:space:]' <"${ANNOTATION_ENABLED_STATE}")"
    fi

    if [[ "${enabled}" != "true" && "${enabled}" != "false" ]]; then
        fail "ENABLE_SCREENSHARE_ANNOTATION must be 'true' or 'false' (got: ${enabled})."
    fi
    printf '%s\n' "${enabled}" >"${ANNOTATION_ENABLED_STATE}"

    install -d -m 0755 "${plugin_web_dir}"

    env \
    BBB_DOMAIN="${BBB_DOMAIN}" \
    PLUGIN_ENABLED="${enabled}" \
    python3 - "${plugin_src}" "${plugin_web_dir}" "${WEB_CONFIG}" <<'PY'
import gzip
import hashlib
import json
import os
import sys
from pathlib import Path

src_dir = Path(sys.argv[1])
web_dir = Path(sys.argv[2])
web_config = Path(sys.argv[3])
domain = os.environ["BBB_DOMAIN"]
enabled = os.environ["PLUGIN_ENABLED"] == "true"

checksums_file = src_dir / "checksums.json"
if checksums_file.is_file():
    checksums = json.loads(checksums_file.read_text(encoding="utf-8"))
    for name, expected in checksums.items():
        actual = hashlib.sha256((src_dir / name).read_bytes()).hexdigest()
        if actual != expected:
            raise SystemExit(f"Checksum mismatch for plugin file: {name}")

bundle_bytes = (src_dir / "KotoraScreenshareAnnotation.js").read_bytes()
bundle_hash = hashlib.sha256(bundle_bytes).hexdigest()[:12]
hashed_name = f"KotoraScreenshareAnnotation-{bundle_hash}.js"

for existing in web_dir.glob("KotoraScreenshareAnnotation-*.js*"):
    if existing.name not in (hashed_name, hashed_name + ".gz"):
        existing.unlink()

(web_dir / hashed_name).write_bytes(bundle_bytes)
(web_dir / (hashed_name + ".gz")).write_bytes(
    gzip.compress(bundle_bytes, compresslevel=5, mtime=0)
)
os.chmod(web_dir / hashed_name, 0o644)
os.chmod(web_dir / (hashed_name + ".gz"), 0o644)

license_file = src_dir / "KotoraScreenshareAnnotation.js.LICENSE.txt"
if license_file.is_file():
    license_dest = web_dir / "KotoraScreenshareAnnotation.js.LICENSE.txt"
    license_dest.write_bytes(license_file.read_bytes())
    os.chmod(license_dest, 0o644)

manifest = json.loads((src_dir / "manifest.json").read_text(encoding="utf-8"))
manifest["javascriptEntrypointUrl"] = (
    f"https://{domain}/plugins/screenshare-annotation/{hashed_name}"
)
manifest_dest = web_dir / "manifest.json"
manifest_dest.write_text(
    json.dumps(manifest, ensure_ascii=False, indent=2) + "\n",
    encoding="utf-8",
)
os.chmod(manifest_dest, 0o644)

manifest_url = f"https://{domain}/plugins/screenshare-annotation/manifest.json"
suffixes = (
    "/plugins/screenshare-annotation/manifest.json",
    "/branding/plugins/screenshare-annotation/manifest.json",
)
lines = web_config.read_text(encoding="utf-8").splitlines() if web_config.exists() else []
existing_raw = None
for line in lines:
    key, sep, value = line.partition("=")
    if sep and key == "pluginManifests":
        existing_raw = value.strip()

entries = []
if existing_raw:
    try:
        parsed = json.loads(existing_raw)
        if isinstance(parsed, list):
            entries = [
                item for item in parsed
                if not (isinstance(item, dict) and str(item.get("url", "")).endswith(suffixes))
            ]
    except json.JSONDecodeError:
        entries = []

if enabled:
    entries.append({"url": manifest_url})

new_value = json.dumps(entries, separators=(",", ":")) if entries else ""
updated = []
seen = False
for line in lines:
    key, sep, _value = line.partition("=")
    if sep and key == "pluginManifests":
        seen = True
        if new_value:
            updated.append(f"pluginManifests={new_value}")
    else:
        updated.append(line)

if not seen and new_value:
    updated.append(f"pluginManifests={new_value}")

web_config.write_text("\n".join(updated) + ("\n" if updated else ""), encoding="utf-8")
PY
}

capture_previous_default_presentation() {
    [[ -f "${DEFAULT_PRESENTATION_STATE}" ]] && return

    python3 - "${WEB_CONFIG}" "${DEFAULT_PRESENTATION_STATE}" <<'PY'
import json
import sys
from pathlib import Path

key = "beans.presentationService.defaultUploadedPresentation"
path = Path(sys.argv[1])
lines = path.read_text(encoding="utf-8").splitlines() if path.exists() else []
value = None

for line in lines:
    current_key, separator, current_value = line.partition("=")
    if separator and current_key == key:
        value = current_value

state = {
    "present": value is not None,
    "value": value,
}
Path(sys.argv[2]).write_text(
    json.dumps(state, ensure_ascii=False, indent=2) + "\n",
    encoding="utf-8",
)
PY
}

capture_previous_config() {
    local temporary_html5
    local temporary_state

    [[ -f "${STATE_FILE}" ]] && return

    temporary_html5="$(mktemp)"
    temporary_state="$(mktemp)"
    yq eval -o=json '.' "${HTML5_CONFIG}" >"${temporary_html5}"
    python3 - "${WEB_CONFIG}" "${temporary_html5}" >"${temporary_state}" <<'PY'
import json
import sys
from pathlib import Path

html5 = json.loads(Path(sys.argv[2]).read_text(encoding="utf-8")) or {}
web_path = Path(sys.argv[1])
web_lines = web_path.read_text(encoding="utf-8").splitlines() if web_path.exists() else []
web_values = {}

for line in web_lines:
    key, separator, value = line.partition("=")
    if separator and key in {"defaultWelcomeMessage", "defaultWelcomeMessageFooter"}:
        web_values[key] = value


def setting(container, key):
    return {
        "present": key in container,
        "value": container.get(key),
    }


public = html5.get("public") or {}
app = public.get("app") or {}
branding = app.get("branding") or {}
default_settings = app.get("defaultSettings") or {}
application = default_settings.get("application") or {}
state = {
    "html5": {
        "client_title": setting(app, "clientTitle"),
        "copyright": setting(app, "copyright"),
        "custom_style_url": setting(app, "customStyleUrl"),
        "display_branding_area": setting(branding, "displayBrandingArea"),
        "fallback_locale": setting(application, "fallbackLocale"),
        "legacy_override_locale": setting(app, "overrideLocale"),
        "override_locale": setting(application, "overrideLocale"),
    },
    "web": {
        key: {
            "present": key in web_values,
            "value": web_values.get(key),
        }
        for key in ("defaultWelcomeMessage", "defaultWelcomeMessageFooter")
    },
}

json.dump(state, sys.stdout, ensure_ascii=False, indent=2)
sys.stdout.write("\n")
PY
    install -m 0644 "${temporary_state}" "${STATE_FILE}"
    rm -f "${temporary_html5}" "${temporary_state}"
}

capture_previous_locale() {
    if [[ ! -f "${LOCALE_STATE}" && -f "${LOCALE_FILE}" ]]; then
        install -m 0644 "${LOCALE_FILE}" "${LOCALE_STATE}"
    fi

    if [[ ! -f "${LOCALE_GZIP_STATE}" && -f "${LOCALE_GZIP}" ]]; then
        install -m 0644 "${LOCALE_GZIP}" "${LOCALE_GZIP_STATE}"
    fi
}

update_locale() {
    local temporary_locale_gzip

    [[ -f "${LOCALE_FILE}" ]] || fail "Missing BigBlueButton Vietnamese locale."

    python3 - "${LOCALE_FILE}" "${INSTALLED_THEME_DIR}/locale-overrides.json" <<'PY'
import json
import sys
from pathlib import Path

locale_path = Path(sys.argv[1])
override_path = Path(sys.argv[2])
locale = json.loads(locale_path.read_text(encoding="utf-8"))
overrides = json.loads(override_path.read_text(encoding="utf-8"))
locale.update(overrides)
locale_path.write_text(
    json.dumps(locale, ensure_ascii=False, indent=2) + "\n",
    encoding="utf-8",
)
PY

    temporary_locale_gzip="$(mktemp)"
    gzip -c -9 "${LOCALE_FILE}" >"${temporary_locale_gzip}"
    install -m 0644 "${temporary_locale_gzip}" "${LOCALE_GZIP}"
    rm -f "${temporary_locale_gzip}"
}

capture_previous_html5_index() {
    if [[ ! -f "${HTML5_INDEX_STATE}" && -f "${HTML5_INDEX}" ]]; then
        install -m 0644 "${HTML5_INDEX}" "${HTML5_INDEX_STATE}"
    fi

    if [[ ! -f "${HTML5_INDEX_GZIP_STATE}" && -f "${HTML5_INDEX_GZIP}" ]]; then
        install -m 0644 "${HTML5_INDEX_GZIP}" "${HTML5_INDEX_GZIP_STATE}"
    fi
}

update_html5_index() {
    local temporary_index_gzip

    [[ -f "${HTML5_INDEX}" ]] || fail "Missing BigBlueButton HTML5 index.html."

    env \
    EXTERNAL_MEDIA_FIX_URL="${EXTERNAL_MEDIA_FIX_URL}" \
    python3 - "${HTML5_INDEX}" <<'PY'
import os
import re
import sys
from html import escape
from pathlib import Path

path = Path(sys.argv[1])
content = path.read_text(encoding="utf-8")
script_url = escape(os.environ["EXTERNAL_MEDIA_FIX_URL"], quote=True)

content = re.sub(
    r'[ \t\r\n]*<script\b(?=[^>]*\bid=["\']edura-external-media-fix["\'])[^>]*></script>',
    "",
    content,
    flags=re.IGNORECASE,
)
script_tag = (
    f'<script id="edura-external-media-fix" defer src="{script_url}"></script>'
)
if not re.search(r"</head>", content, flags=re.IGNORECASE):
    raise SystemExit("Missing </head> tag in BigBlueButton HTML5 index.html.")

content = re.sub(
    r"</head>",
    f"\n{script_tag}\n</head>",
    content,
    count=1,
    flags=re.IGNORECASE,
)
path.write_text(content, encoding="utf-8")
PY

    if [[ -f "${HTML5_INDEX_GZIP}" ]]; then
        temporary_index_gzip="$(mktemp)"
        gzip -c -9 "${HTML5_INDEX}" >"${temporary_index_gzip}"
        install -m 0644 "${temporary_index_gzip}" "${HTML5_INDEX_GZIP}"
        rm -f "${temporary_index_gzip}"
    fi
}

install_apply_config_hook() {
    python3 - "${APPLY_CONFIG}" "${MARKER_START}" "${MARKER_END}" <<'PY'
import sys
from pathlib import Path

path = Path(sys.argv[1])
start = sys.argv[2]
end = sys.argv[3]
block = (
    f"{start}\n"
    "if [[ -x /etc/bigbluebutton/edura-theme/apply-theme.sh ]]; then\n"
    "    /etc/bigbluebutton/edura-theme/apply-theme.sh --no-restart\n"
    "fi\n"
    f"{end}"
)

content = path.read_text(encoding="utf-8") if path.exists() else "#!/bin/bash\n"
start_index = content.find(start)
end_index = content.find(end)

if start_index >= 0 and end_index >= start_index:
    end_index += len(end)
    content = content[:start_index].rstrip() + "\n\n" + block + content[end_index:]
else:
    content = content.rstrip() + "\n\n" + block + "\n"

path.write_text(content, encoding="utf-8")
PY

    chmod 0755 "${APPLY_CONFIG}"
}

if [[ "${EUID}" -ne 0 ]]; then
    fail "Run this script as root."
fi

for command_name in bbb-conf gzip install jq nginx python3 sha256sum yq; do
    require_command "${command_name}"
done

for required_file in \
    branding.json \
    custom.css.template \
    external-media-fix.js \
    playback.css.template \
    playback.js \
    locale-overrides.json \
    favicon.ico \
    logo.png \
    slide-1.png; do
    [[ -f "${SOURCE_THEME_DIR}/${required_file}" ]] \
        || fail "Missing theme file: ${SOURCE_THEME_DIR}/${required_file}"
done

install -d -m 0755 "${INSTALLED_THEME_DIR}" "${WEB_ROOT}"
touch "${HTML5_CONFIG}" "${WEB_CONFIG}"

if [[ "${RUNNING_INSTALLED}" == false ]]; then
    install -m 0644 "${SOURCE_THEME_DIR}/branding.json" "${INSTALLED_THEME_DIR}/branding.json"
    install -m 0644 "${SOURCE_THEME_DIR}/custom.css.template" "${INSTALLED_THEME_DIR}/custom.css.template"
    install -m 0644 "${SOURCE_THEME_DIR}/external-media-fix.js" "${INSTALLED_THEME_DIR}/external-media-fix.js"
    install -m 0644 "${SOURCE_THEME_DIR}/playback.css.template" "${INSTALLED_THEME_DIR}/playback.css.template"
    install -m 0644 "${SOURCE_THEME_DIR}/playback.js" "${INSTALLED_THEME_DIR}/playback.js"
    install -m 0644 "${SOURCE_THEME_DIR}/locale-overrides.json" "${INSTALLED_THEME_DIR}/locale-overrides.json"
    install -m 0644 "${SOURCE_THEME_DIR}/favicon.ico" "${INSTALLED_THEME_DIR}/favicon.ico"
    install -m 0644 "${SOURCE_THEME_DIR}/logo.png" "${INSTALLED_THEME_DIR}/logo.png"
    install -m 0644 "${SOURCE_THEME_DIR}/slide-1.png" "${INSTALLED_THEME_DIR}/slide-1.png"
    install -m 0755 "${BASH_SOURCE[0]}" "${INSTALL_ROOT}/apply-theme.sh"
fi

if [[ "${RUNNING_INSTALLED}" == false && -n "${BBB_CLASSROOM_RELEASE:-}" ]]; then
    install -d -m 0755 "${INSTALL_ROOT}/release"
    install -m 0644 "${BBB_CLASSROOM_RELEASE}"/* "${INSTALL_ROOT}/release/"
    install -m 0644 "${REPO_ROOT}/client/install.py" "${INSTALL_ROOT}/install.py"
fi
if [[ "${RUNNING_INSTALLED}" == false && -f "${INSTALL_ROOT}/install.py" ]]; then
    for file in mobile-chat.css presenter-pip.js site-icon.png; do
        install -m 0644 "${SOURCE_THEME_DIR}/$file" "${INSTALLED_THEME_DIR}/$file"
    done
fi
if [[ "${RUNNING_INSTALLED}" == false && -d "${SOURCE_PLUGINS_DIR}/screenshare-annotation" ]]; then
    install -d -m 0755 "${INSTALLED_PLUGINS_DIR}/screenshare-annotation"
    install -m 0644 "${SOURCE_PLUGINS_DIR}/screenshare-annotation"/* "${INSTALLED_PLUGINS_DIR}/screenshare-annotation/"
fi

capture_previous_config
capture_previous_default_presentation
capture_previous_plugin_manifests
capture_previous_playback
capture_previous_locale
capture_previous_html5_index

CENTER_NAME="$(read_branding_value '.center_name')"
readonly CENTER_NAME
CLIENT_TITLE="$(read_branding_value '.client_title')"
readonly CLIENT_TITLE
COPYRIGHT_TEXT="$(read_branding_value '.copyright')"
readonly COPYRIGHT_TEXT
HOTLINE="$(read_branding_value '.hotline')"
readonly HOTLINE
SUPPORT_EMAIL="$(read_branding_value '.support_email')"
readonly SUPPORT_EMAIL
PRIMARY_COLOR="$(read_branding_value '.colors.primary')"
readonly PRIMARY_COLOR
SECONDARY_COLOR="$(read_branding_value '.colors.secondary')"
readonly SECONDARY_COLOR
BACKGROUND_COLOR="$(read_branding_value '.colors.background')"
readonly BACKGROUND_COLOR
TEXT_COLOR="$(read_branding_value '.colors.text')"
readonly TEXT_COLOR
BBB_DOMAIN="$(resolve_bbb_domain)"
readonly BBB_DOMAIN
DEFAULT_PRESENTATION_URL="https://${BBB_DOMAIN}/branding/slide-1.png"
readonly DEFAULT_PRESENTATION_URL

[[ "${BBB_DOMAIN}" =~ ^[A-Za-z0-9.-]+$ ]] || fail "Invalid BBB domain."
[[ "${SUPPORT_EMAIL}" =~ ^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$ ]] \
    || fail "Invalid support email."

for text_value in \
    "${CENTER_NAME}" \
    "${CLIENT_TITLE}" \
    "${COPYRIGHT_TEXT}" \
    "${HOTLINE}" \
    "${SUPPORT_EMAIL}"; do
    [[ "${text_value}" != *$'\n'* && "${text_value}" != *$'\r'* ]] \
        || fail "Branding text must use a single line."
done

for color in \
    "${PRIMARY_COLOR}" \
    "${SECONDARY_COLOR}" \
    "${BACKGROUND_COLOR}" \
    "${TEXT_COLOR}"; do
    [[ "${color}" =~ ^#[0-9A-Fa-f]{6}$ ]] || fail "Invalid branding color: ${color}"
done

temporary_css="$(mktemp)"
temporary_playback_css="$(mktemp)"
trap 'rm -f "${temporary_css}" "${temporary_playback_css}"' EXIT
render_stylesheet "${INSTALLED_THEME_DIR}/custom.css.template" "${temporary_css}"
render_stylesheet "${INSTALLED_THEME_DIR}/playback.css.template" "${temporary_playback_css}"

STYLE_VERSION="$(sha256sum "${temporary_css}" | awk '{print substr($1, 1, 12)}')"
readonly STYLE_VERSION
STYLE_URL="https://${BBB_DOMAIN}/branding/custom.css?v=${STYLE_VERSION}"
readonly STYLE_URL
PLAYBACK_STYLE_VERSION="$(sha256sum "${temporary_playback_css}" | awk '{print substr($1, 1, 12)}')"
readonly PLAYBACK_STYLE_VERSION
PLAYBACK_STYLE_URL="https://${BBB_DOMAIN}/branding/playback.css?v=${PLAYBACK_STYLE_VERSION}"
readonly PLAYBACK_STYLE_URL
PLAYBACK_SCRIPT_VERSION="$(sha256sum "${INSTALLED_THEME_DIR}/playback.js" | cut -c1-12)"
PLAYBACK_SCRIPT_URL="/branding/playback-${PLAYBACK_SCRIPT_VERSION}.js"
readonly PLAYBACK_SCRIPT_URL
install -m 0644 "${INSTALLED_THEME_DIR}/playback.js" "${WEB_ROOT}/playback-${PLAYBACK_SCRIPT_VERSION}.js"
EXTERNAL_MEDIA_FIX_VERSION="$(sha256sum "${INSTALLED_THEME_DIR}/external-media-fix.js" | awk '{print substr($1, 1, 12)}')"
readonly EXTERNAL_MEDIA_FIX_VERSION
EXTERNAL_MEDIA_FIX_URL="/branding/external-media-fix.js?v=${EXTERNAL_MEDIA_FIX_VERSION}"
readonly EXTERNAL_MEDIA_FIX_URL

install -m 0644 "${temporary_css}" "${WEB_ROOT}/custom.css"
install -m 0644 "${temporary_playback_css}" "${WEB_ROOT}/playback.css"
install -m 0644 "${INSTALLED_THEME_DIR}/external-media-fix.js" "${WEB_ROOT}/external-media-fix.js"
install -m 0644 "${INSTALLED_THEME_DIR}/favicon.ico" "${WEB_ROOT}/favicon.ico"
install -m 0644 "${INSTALLED_THEME_DIR}/logo.png" "${WEB_ROOT}/logo.png"
install -m 0644 "${INSTALLED_THEME_DIR}/slide-1.png" "${WEB_ROOT}/slide-1.png"

cat >"${NGINX_CONFIG}" <<'NGINX'
location = /favicon.ico {
    alias /var/www/bigbluebutton-default/site/favicon.ico;
    access_log off;
    expires 7d;
}

location = /logo.png {
    alias /var/www/bigbluebutton-default/site/logo.png;
    access_log off;
    expires 1h;
}

location /branding/ {
    alias /var/www/bigbluebutton-default/site/;
    access_log off;
    expires 1h;
}
NGINX

env \
CLIENT_TITLE="${CLIENT_TITLE}" \
COPYRIGHT_TEXT="${COPYRIGHT_TEXT}" \
STYLE_URL="${STYLE_URL}" \
yq eval --inplace '
    .public.app.clientTitle = strenv(CLIENT_TITLE) |
    .public.app.copyright = strenv(COPYRIGHT_TEXT) |
    .public.app.customStyleUrl = strenv(STYLE_URL) |
    .public.app.defaultSettings.application.fallbackLocale = "en" |
    .public.app.defaultSettings.application.overrideLocale = "vi-VN" |
    .public.app.branding.displayBrandingArea = true |
    del(.public.app.overrideLocale) |
    del(.public.branding)
' "${HTML5_CONFIG}"

update_web_properties
install_screenshare_annotation_plugin
if [[ -f "${INSTALL_ROOT}/install.py" ]]; then
    python3 "${INSTALL_ROOT}/install.py" "$(dirname "${HTML5_INDEX}")" "${WEB_ROOT}" "${INSTALL_ROOT}"
else
    update_locale
    update_html5_index
fi
update_playback_page
if [[ -f "${PLAYBACK_INDEX}" ]]; then gzip -c "${PLAYBACK_INDEX}" > "${PLAYBACK_INDEX}.gz"; fi
install_apply_config_hook

nginx -t

if [[ "${NO_RESTART}" == false ]]; then
    bbb-conf --restart
elif command -v systemctl >/dev/null 2>&1 && systemctl is-active --quiet nginx; then
    systemctl reload nginx
fi

printf 'Applied the %s theme for %s.\n' "${CENTER_NAME}" "${BBB_DOMAIN}"
