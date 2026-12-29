#!/usr/bin/env bash
# 040/AC-016.2,NFR-001: real nginx must isolate Data/asset fanout from document and live quotas.
set -euo pipefail
root="$(cd "$(dirname "$0")/../../.." && pwd -P)"
docker run --rm -i --network none --read-only --tmpfs /tmp --tmpfs /var/cache/nginx --tmpfs /var/run \
  -v "$root/infra/server/files/nginx:/source:ro" nginx:1.27-alpine /bin/sh -s <<'SH'
set -eu
sed '/# The certificate check/,$d' /source/xnurse-limits.conf > /tmp/maps.conf
# Keep the production location selection and limits; use local plaintext and a labelled test upstream.
sed -e '/ssl_certificate/d' -e '/include snippets/d' \
  -e '/^server {/a\
  listen 127.0.0.1:8080;' /source/painel.x-coach.app.conf > /tmp/panel.conf
cat > /tmp/nginx.conf <<'CONF'
pid /tmp/nginx.pid;
error_log /tmp/error.log;
events {}
http {
 access_log off;
 include /tmp/maps.conf;
 include /tmp/panel.conf;
 server { listen 127.0.0.1:8090; return 200 "labelled gateway fixture\n"; }
}
CONF
nginx -t -c /tmp/nginx.conf
nginx -c /tmp/nginx.conf
ask() { wget -S -O /dev/null "http://127.0.0.1:8080$1" 2>&1 | sed -n 's/.*HTTP\/1.1 \([0-9]*\).*/\1/p' | tail -n 1; }
for n in $(seq 1 100); do
  [ "$(ask /dados/lab/assets/$n.js)" = 200 ] || { echo "Data fanout refused" >&2; exit 1; }
done
[ "$(ask /)" = 200 ] || { echo "Data fanout consumed the document quota" >&2; exit 1; }
[ "$(ask /vivo)" = 200 ] || { echo "Data fanout consumed the live quota" >&2; exit 1; }
for n in $(seq 1 100); do
  [ "$(ask /flags/us.svg)" = 200 ] || { echo "Asset fanout refused" >&2; exit 1; }
done
data_refused=0
for n in $(seq 1 70); do
  if [ "$(ask /dados/lab/assets/extra.js)" = 429 ]; then data_refused=1; fi
done
[ "$data_refused" = 1 ] || { echo "Data excess was not bounded" >&2; exit 1; }
assets_refused=0
for n in $(seq 1 220); do
  if [ "$(ask /flags/us.svg)" = 429 ]; then assets_refused=1; fi
done
[ "$assets_refused" = 1 ] || { echo "Asset excess was not bounded" >&2; exit 1; }
[ "$(ask /)" = 200 ] || { echo "Asset fanout consumed the document quota" >&2; exit 1; }
[ "$(ask /vivo)" = 200 ] || { echo "Asset fanout consumed the live quota" >&2; exit 1; }
refused=0
for n in $(seq 1 16); do
  if [ "$(ask /entrar)" = 429 ]; then refused=1; fi
done
[ "$refused" = 1 ] || { echo "Entry protection was lost" >&2; exit 1; }
nginx -s quit -c /tmp/nginx.conf
echo "ok: real nginx isolates Data and asset quotas; document/live remain usable and entry protection refuses excess"
SH
