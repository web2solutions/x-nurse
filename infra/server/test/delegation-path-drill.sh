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
# Guarantee this sample actually exercises a letter whose hexadecimal case can change.
ticket="a${ticket#?}"
upper="$(printf '%s' "$ticket" | tr 'a-f' 'A-F')"
for capability in "$ticket" "$upper"; do
  for suffix in '' '/' '/_nuxt/app.js' '/api/query?token=must-not-be-kept'; do
    path="/dados/$capability$suffix"
    wget -q -O /tmp/response --header='Referer: https://referrer.example/page' \
      "http://127.0.0.1:8080$path"
    # The actual routed URI remains untouched; only its query is absent from $uri.
    test "$(cat /tmp/response)" = "${path%%\?*}"
  done
  wget -q -O /tmp/response "http://127.0.0.1:8080/_next/static/$capability.js"
  test "$(cat /tmp/response)" = "/_next/static/$capability.js"
done
nginx -s quit -c /tmp/nginx.conf
test "$(wc -l < /tmp/requests.jsonl)" -eq 10
test "$(wc -l < /tmp/access.log)" -eq 10
test "$(sed -n 's/.*"requestId":"\([^"]*\)".*/\1/p' /tmp/requests.jsonl | sort -u | wc -l)" -eq 10
for suffix in '' '/' '/_nuxt/app.js' '/api/query'; do
  test "$(grep -Fc "\"path\":\"/dados/[hidden]$suffix\"" /tmp/requests.jsonl)" -eq 2
  test "$(grep -Fc "GET /dados/[hidden]$suffix\"" /tmp/access.log)" -eq 2
done
for capability in "$ticket" "$upper"; do
  grep -Fq "\"path\":\"/_next/static/$capability.js\"" /tmp/requests.jsonl
  if grep -Fq "/dados/$capability" /tmp/requests.jsonl /tmp/access.log; then exit 2; fi
done
if grep -Fq 'must-not-be-kept' /tmp/requests.jsonl /tmp/access.log; then exit 3; fi
echo 'ok: real nginx preserves routing and public assets; both access formats redact lowercase/uppercase Data capabilities at bare, slash, asset and query paths'
SH
