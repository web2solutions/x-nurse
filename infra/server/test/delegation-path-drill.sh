#!/usr/bin/env bash
# 040/AC-015.1 NFR-004: real nginx redacts a Data bearer only in both access log formats.
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd -P)"
docker run --rm -i --network none --read-only --tmpfs /tmp --tmpfs /var/cache/nginx --tmpfs /var/run \
  -v "$root/infra/server/files/nginx/xnurse-limits.conf:/source/limits.conf:ro" \
  nginx:1.27-alpine /bin/sh -s <<'SH'
set -eu
sed '/# The certificate check/,$d' /source/limits.conf > /tmp/maps.conf
cat > /tmp/nginx.conf <<'CONF'
pid /tmp/nginx.pid;
error_log /tmp/error.log;
events {}
http {
 include /tmp/maps.conf;
 access_log /tmp/requests.jsonl xnurse_origin;
 access_log /tmp/access.log xnurse;
 server {
  listen 127.0.0.1:8080;
  location / { return 200 "$uri"; }
 }
}
CONF
nginx -t -c /tmp/nginx.conf
nginx -c /tmp/nginx.conf
ticket="$(od -An -N24 -tx1 /dev/urandom | tr -d ' \n')"
path="/dados/$ticket/_nuxt/app.js"
wget -q -O /tmp/response --header='Referer: https://referrer.example/page' \
  "http://127.0.0.1:8080$path?token=must-not-be-kept"
# The actual routed URI remains untouched, including the delegated capability.
test "$(cat /tmp/response)" = "$path"
wget -q -O /tmp/response "http://127.0.0.1:8080/_next/static/$ticket.js"
test "$(cat /tmp/response)" = "/_next/static/$ticket.js"
nginx -s quit -c /tmp/nginx.conf
test "$(wc -l < /tmp/requests.jsonl)" -eq 2
test "$(wc -l < /tmp/access.log)" -eq 2
grep -Fq '"path":"/dados/[hidden]/_nuxt/app.js"' /tmp/requests.jsonl
grep -Fq 'GET /dados/[hidden]/_nuxt/app.js' /tmp/access.log
grep -Fq "\"path\":\"/_next/static/$ticket.js\"" /tmp/requests.jsonl
if grep -Fq "/dados/$ticket" /tmp/requests.jsonl /tmp/access.log; then exit 2; fi
if grep -Fq 'must-not-be-kept' /tmp/requests.jsonl /tmp/access.log; then exit 3; fi
echo 'ok: real nginx preserves routing and public assets; both access formats redact Data capability and query'
SH
