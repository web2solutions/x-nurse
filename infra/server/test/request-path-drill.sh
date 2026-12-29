#!/usr/bin/env bash
# 040/AC-010.3, AC-015.1: real nginx resolves an asset without logging its internal path or query.
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd -P)"
docker run --rm -i --network none --read-only --tmpfs /tmp --tmpfs /var/cache/nginx --tmpfs /var/run \
  -v "$root/infra/server/files/nginx/xnurse-limits.conf:/source/limits.conf:ro" \
  nginx:1.27-alpine /bin/sh -s <<'SH'
set -eu
mkdir -p /tmp/current/apps/site/.next/static/chunks
printf 'one' > /tmp/current/apps/site/.next/static/chunks/a.js
printf 'two' > /tmp/current/apps/site/.next/static/chunks/b.css
sed '/# The certificate check/,$d' /source/limits.conf > /tmp/maps.conf
cat > /tmp/nginx.conf <<'CONF'
pid /tmp/nginx.pid;
error_log /tmp/error.log;
events {}
http {
 include /tmp/maps.conf;
 access_log /tmp/requests.jsonl xnurse_origin;
 server {
  listen 127.0.0.1:8080;
  location ~ ^/_next/static/(?<asset>.+)$ {
   root /;
   try_files /tmp/current/apps/site/.next/static/$asset =404;
  }
 }
}
CONF
nginx -t -c /tmp/nginx.conf
nginx -c /tmp/nginx.conf
wget -q -O /dev/null 'http://127.0.0.1:8080/_next/static/chunks/a.js?token=drill-secret-not-retained'
wget -q -O /dev/null 'http://127.0.0.1:8080/_next/static/chunks/b.css'
nginx -s quit -c /tmp/nginx.conf
test "$(wc -l < /tmp/requests.jsonl)" -eq 2
test "$(grep -c '"status":"200"' /tmp/requests.jsonl)" -eq 2
if grep -Eq 'drill-secret-not-retained|/tmp/current|/current/apps' /tmp/requests.jsonl; then exit 2; fi
cat /tmp/requests.jsonl
SH
