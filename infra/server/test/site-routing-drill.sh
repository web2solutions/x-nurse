#!/usr/bin/env bash
# 039/AC-001.1, AC-001.3, 032/FR-004 (T-013): real nginx answers every address of the public site from files,
# with no program of the site behind it.
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd -P)"
docker run --rm -i --network none -v "$root/infra/server/files/nginx:/source:ro" nginx:1.27-alpine /bin/sh -s <<'SH'
set -eu
mkdir -p /tmp/snippets
sed '/# The certificate check/,$d' /source/xnurse-limits.conf > /tmp/maps.conf
cp /source/xnurse-proxy.conf /tmp/snippets/
# The second server of the file, on a local port and without the certificate.
awk 'seen { print } /^}/ { seen = 1 }' /source/x-coach.app.conf \
  | sed -e '/ssl_certificate/d' \
    -e 's|include snippets/xnurse-server.conf;|listen 8080; access_log /tmp/requests.jsonl xnurse_origin;|' > /tmp/site.conf
cat > /tmp/nginx.conf <<'CONF'
pid /tmp/nginx.pid;
error_log /tmp/error.log;
events {}
http {
  include /etc/nginx/mime.types;
  include /tmp/maps.conf;
  upstream xnurse_api { server 127.0.0.1:8788; }
  server { listen 127.0.0.1:8788; location / { return 200 "api $request_uri"; } }
  include /tmp/site.conf;
}
CONF

release=/opt/xnurse/current
file() { mkdir -p "$(dirname "$release/$1")"; printf '%s' "$2" > "$release/$1"; }
for locale in en pt; do
  file "pages/$locale.html" "home $locale"
  file "pages/$locale/404.html" "missing $locale"
  file "pages/$locale/peptides.html" "list $locale"
  file "pages/$locale/peptides/compare.html" "compare $locale"
  file "pages/$locale/peptides/bpc-157.html" "bpc $locale"
done
file pages/robots.txt robots
file apps/site/src/app/icon.svg '<svg/>'
file apps/site/public/home/a.txt public
file apps/site/.next/static/chunks/a.js script
file apps/web/index.html app
mkdir -p /opt/xnurse/public
ln -s "$release/apps/web" /opt/xnurse/public/app

nginx -t -c /tmp/nginx.conf
nginx -c /tmp/nginx.conf

failed=0
# expect <path> <status> [body or Location] [curl options]
expect() {
  path="$1"; status="$2"; want="${3:-}"; shift 2; [ "$#" -gt 0 ] && shift
  got="$(curl -s -o /tmp/body -D /tmp/head -w '%{http_code}' -H 'Host: x-coach.app' "$@" "http://127.0.0.1:8080$path")"
  case "$status" in
    3*) actual="$(sed -n 's/^[Ll]ocation: \(.*\)\r$/\1/p' /tmp/head)" ;;
    *) actual="$(cat /tmp/body)" ;;
  esac
  if [ "$got" != "$status" ] || { [ -n "$want" ] && [ "$actual" != "$want" ]; }; then
    echo "FAIL $path: $got '$actual', expected $status '$want'"; failed=1
  fi
}
site=https://x-coach.app
pt='Accept-Language: pt-BR,pt;q=0.9'

expect /en 200 'home en'
expect /pt/peptides 200 'list pt'
expect '/en/peptides?q=a&sem_scripts=1' 200 'list en'
expect /en/peptides/bpc-157 200 'bpc en'
expect /en/peptides/compare/bpc-157-vs-tb-500 200 'compare en'
expect /pt/peptides/compare/nada-vs-nada 200 'compare pt'
expect /home/a.txt 200 public
expect /robots.txt 200 robots
expect /icon.svg 200 '<svg/>'
expect /_next/static/chunks/a.js 200 script
expect /app/entrar 200 app

expect /en/peptides/nada 404 'missing en'
expect /pt/peptides/nada 404 'missing pt'
expect /xx/peptides 404 'missing en'
expect /wp-admin 404 'missing pt' -H "$pt"
expect /_next/static/chunks/former.js 404
expect /pages/en.html 404
expect /internal/refresh 404

expect / 307 "$site/en"
expect /peptideos 307 "$site/pt/peptides" -H "$pt"
expect /peptides/bpc-157 307 "$site/en/peptides/bpc-157"
expect '/peptideos/comparar/a-vs-b?x=1' 307 "$site/en/peptides/compare/a-vs-b?x=1"
expect /guia/insumos 307 "$site/en/guide/harm-control"
expect /insumos/agulha 307 "$site/en/harm-control/agulha"
expect '/busca?q=a%20b' 307 "$site/en/search?q=a%20b"
expect '/exercicios/supino%20reto' 307 "$site/en/exercises/supino%20reto"
# A line break in an address never reaches a header of the answer.
expect '/peptideos/a%0d%0aX-Bad:1' 404
expect '/peptideos?x=1' 307 "$site/en/peptides?x=1"
expect /peptideos/comparar/a-vs-b/mais 307 "$site/en/peptides/compare/a-vs-b/mais"
expect /pt/peptideos 308 "$site/pt/peptides"
expect /en/guide/insumos 308 "$site/en/guide/harm-control"
expect /pt/calculadoras/reconstituicao 308 "$site/pt/calculators/reconstitution"
expect /pt/peptides/comparar/a-vs-b 308 "$site/pt/peptides/compare/a-vs-b"
expect /en/peptides/ 308 "$site/en/peptides"

expect /entrar 307 "$site/app/entrar"
expect '/confirmar?token=abc' 307 "$site/app/confirmar?token=abc"
expect /p/protocolo/Ab_1-2 302 "$site/app/p/protocolo/Ab_1-2"
expect /p/agenda/Ab_1-2 302 "$site/app/p/agenda/Ab_1-2"
expect /convite/Parceira 307 "$site/app/criar-conta?ref=Parceira"
expect /convite/a%20b 307 "$site/app/criar-conta"

expect /v1/health 200 'api /v1/health'
expect /v1/public/calendar/secret-capability 200 'api /v1/public/calendar/secret-capability'
expect /v1/jobs/run 404
expect /app/p/protocolo/secret-capability 200 app

nginx -s quit -c /tmp/nginx.conf
if grep -e secret-capability -e Ab_1-2 /tmp/requests.jsonl; then echo 'FAIL: a token of a private link is in a log'; failed=1; fi
[ "$failed" = 0 ]
echo 'ok: real nginx answers every address of the public site from files, redirects the others, and logs no token'
SH
