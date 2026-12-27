#!/usr/bin/env bash
# 035/AC-017.1 (T-038): a link, used once and valid for one hour, with which the owner creates the account
# of the panel on the screen. It also replaces a forgotten password or a lost phone: the former account
# works until the new one is ready.
#   sudo xnurse-panel-link EMAIL

set -euo pipefail
umask 077

fail() { echo "panel-link.sh: $1" >&2; exit "${2:-1}"; }
[ "$(id -u)" -eq 0 ] || fail "run it with sudo" 2
[[ "${1:-}" =~ ^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$ ]] || fail "usage: panel-link.sh EMAIL" 2
state=/var/lib/xnurse-panel
[ -d "$state" ] || fail "the panel never started: systemctl status xnurse-panel"

token="$(openssl rand -hex 32)"
jq -n --arg email "${1,,}" --arg token "$(printf %s "$token" | sha256sum | cut -d ' ' -f 1)" \
  --argjson until "$(($(date +%s) + 3600))" '{email: $email, token: $token, until: ($until * 1000)}' > "$state/invite.new"
chown xnurse-panel:xnurse-panel "$state/invite.new"
mv "$state/invite.new" "$state/invite.json"
# The part after # never reaches a server or its records.
echo "https://painel.x-coach.app/criar#$token"
