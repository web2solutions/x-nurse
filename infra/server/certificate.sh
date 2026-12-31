#!/usr/bin/env bash
# 035/FR-001 (T-015): the certificate of a public name, once its DNS record points here. certbot renews
# it by its own timer, and nginx then reads the new one. After it, setup.sh publishes the name.
#   sudo xnurse-certificate api.x-coach.app
#   sudo xnurse-certificate painel.x-coach.app
#   sudo xnurse-certificate x-coach.app          also holds www.x-coach.app (the cutover)
#   sudo xnurse-certificate mail.x-coach.app     for the mail that the server receives (048/FR-021)

set -euo pipefail

fail() { echo "certificate.sh: $1" >&2; exit "${2:-1}"; }
[ "$(id -u)" -eq 0 ] || fail "run it with sudo" 2
hook='systemctl reload nginx'
case "${1:-}" in
  mail.x-coach.app) names=(-d "$1"); hook='postfix reload' ;;
  x-coach.app) names=(-d x-coach.app -d www.x-coach.app) ;;
  api.x-coach.app | office.x-coach.app | painel.x-coach.app) names=(-d "$1") ;;
  *) fail "usage: certificate.sh x-coach.app | api.x-coach.app | office.x-coach.app | painel.x-coach.app | mail.x-coach.app" 2 ;;
esac

# The authority sends its warnings to nobody: the watcher of T-023 reads the date of each certificate.
certbot certonly --non-interactive --agree-tos --register-unsafely-without-email --webroot \
  --webroot-path /var/lib/xnurse/acme --cert-name "$1" --key-type ecdsa \
  --deploy-hook "$hook" "${names[@]}"
