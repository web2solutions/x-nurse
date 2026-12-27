#!/usr/bin/env bash
# 035/FR-009, NFR-004 (T-010): keeps a secret that another company issued. The value comes from the
# input, never from an argument, and is never printed. From the machine that has it:
#   printf %s "$RESEND_API_KEY" | ssh admin@SERVER sudo xnurse-secret RESEND_API_KEY

set -euo pipefail
umask 077

fail() { echo "secret.sh: $1" >&2; exit "${2:-1}"; }
[ "$(id -u)" -eq 0 ] || fail "run it with sudo" 2
[ ! -t 0 ] || fail "send the value by the input" 2
name="${1:-}"
value="$(head -c 4096)"
[[ "$value" =~ ^[A-Za-z0-9._~+/=:@-]{8,}$ ]] || fail "the value is empty, or has characters that a key does not have" 2

case "$name" in
  RESEND_API_KEY)
    printf '[smtp.resend.com]:2465 resend:%s\n' "$value" > /etc/postfix/sasl_passwd
    postmap /etc/postfix/sasl_passwd
    systemctl reload postfix
    ;;
  GOOGLE_CLIENT_ID | GOOGLE_CLIENT_SECRET)
    [ -e /etc/xnurse/api.env ] || fail "run xnurse-settings first"
    sed "/^$name=/d" /etc/xnurse/api.env > /etc/xnurse/api.env.new
    printf '%s=%s\n' "$name" "$value" >> /etc/xnurse/api.env.new
    # The same file, with its mode and owner.
    cat /etc/xnurse/api.env.new > /etc/xnurse/api.env
    rm /etc/xnurse/api.env.new
    echo "the API reads it at its next start: systemctl reload-or-restart xnurse-api"
    ;;
  # The keys of the panel (040/FR-012, FR-014). Only its program that reaches the internet gets them.
  LINEAR_API_KEY | GITHUB_ACTIONS_KEY)
    case "$name" in LINEAR*) file=linear ;; *) file=github ;; esac
    printf '%s\n' "$value" > "/etc/xnurse/$file.key"
    systemctl restart xnurse-panel-outside
    ;;
  *) fail "usage: secret.sh RESEND_API_KEY | GOOGLE_CLIENT_ID | GOOGLE_CLIENT_SECRET | LINEAR_API_KEY | GITHUB_ACTIONS_KEY" 2 ;;
esac
echo "$name: kept"
