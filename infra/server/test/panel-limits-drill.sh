#!/usr/bin/env bash
# 040/AC-022.2,NFR-001: real nginx must isolate Data/asset fanout from document and live quotas.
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
# Each request has its own result file. xargs propagates every failed worker; no pipeline can
# turn a connection failure, timeout or unexpected HTTP response into a missing 429.
cat > /tmp/panel-request.sh <<'REQUEST'
#!/bin/sh
set -eu
directory="$1"
path="$2"
id="$3"
case "$path" in */) path="${path}${id}.js" ;; esac
result=0
wget -T 10 -S -O /dev/null "http://127.0.0.1:8080$path" 2>"$directory/$id.headers" || result=$?
code="$(awk '$1 ~ /^HTTP\/1\.[01]$/ {code=$2; count++}
  END {if (count != 1 || (code != 200 && code != 429)) exit 1; print code}' \
  "$directory/$id.headers")" || { echo 'Request did not return exactly one expected HTTP status' >&2; exit 1; }
case "$code:$result" in 200:0|429:1) ;; *) echo 'Request transport failed or returned an inconsistent status' >&2; exit 1 ;; esac
printf '%s\n' "$code" > "$directory/$id.code"
REQUEST
burst() {
  label="$1"
  count="$2"
  route="$3"
  mode="$4"
  directory="/tmp/$label"
  mkdir "$directory"
  started="$(cut -d ' ' -f1 /proc/uptime)"
  # A bounded concurrent burst exercises the configured bucket before it can refill between
  # hundreds of serial wget/sed/tail processes. The quotas themselves remain production values.
  seq 1 "$count" | xargs -n 1 -P 32 /bin/sh /tmp/panel-request.sh "$directory" "$route"
  test "$(find "$directory" -name '*.code' | wc -l)" -eq "$count"
  accepted="$(cat "$directory"/*.code | awk '$0 == 200 {n++} END {print n+0}')"
  limited="$(cat "$directory"/*.code | awk '$0 == 429 {n++} END {print n+0}')"
  test "$((accepted + limited))" -eq "$count"
  case "$mode" in
    accepted) test "$accepted" -eq "$count" || { echo "$label fanout was refused" >&2; exit 1; } ;;
    bounded) test "$limited" -gt 0 || { echo "$label excess was not bounded" >&2; exit 1; } ;;
    *) echo 'Unknown burst expectation' >&2; exit 1 ;;
  esac
  ended="$(cut -d ' ' -f1 /proc/uptime)"
  elapsed="$(awk -v start="$started" -v end="$ended" 'BEGIN {printf "%.0f", (end-start)*1000}')"
  echo "ok: $label total=$count accepted=$accepted limited=$limited elapsed_ms=$elapsed workers=32"
}
burst data-fanout 100 /dados/lab/assets/ accepted
burst document-after-data 1 / accepted
burst live-after-data 1 /vivo accepted
burst data-excess 180 /dados/lab/assets/extra.js bounded
burst assets-fanout 100 /flags/us.svg accepted
burst assets-excess 350 /flags/us.svg bounded
burst document-after-assets 1 / accepted
burst live-after-assets 1 /vivo accepted
burst entry-protection 32 /entrar bounded
burst document-protection 50 / bounded
burst live-protection 50 /vivo bounded
nginx -s quit -c /tmp/nginx.conf
echo "ok: real nginx isolates Data and asset quotas; document/live remain usable and entry protection refuses excess"
SH
