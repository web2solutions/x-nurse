#!/usr/bin/env bash
# 035/AC-017.1 to AC-017.5 (T-038): the real panel, behind the real nginx and with a real PM2, in a
# disposable Ubuntu 24.04, driven by a browser. The product is a stand-in, because instances-drill.sh
# already replaces the real one under load. Needs Docker. It removes what it creates.
# Usage: infra/server/test/panel-drill.sh
set -euo pipefail

# shellcheck source=infra/server/test/lab.sh
. "$(dirname "$0")/lab.sh"

bun=/opt/xnurse/bun/current/bun
site=/etc/letsencrypt/live/painel.x-coach.app

start_server --sysctl net.ipv4.tcp_migrate_req=1 -p 127.0.0.1::443
started
server bash -c 'mkdir -p -m 700 /root/.ssh && ssh-keygen -q -t ed25519 -N "" -f /tmp/key && cp /tmp/key.pub /root/.ssh/authorized_keys'
out="$(server /repo/infra/server/setup.sh 2>&1)" || { printf '%s\n' "$out" >&2; fail "setup"; }
server bash -c 'for name in painel.x-coach.app x-coach.app api.x-coach.app office.x-coach.app; do
    site="/etc/letsencrypt/live/$name"; mkdir -p "$site"
    openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -days 90 -subj "/CN=$name" \
      -addext "subjectAltName=DNS:$name" -keyout "$site/privkey.pem" -out "$site/fullchain.pem" 2>/dev/null
  done'
server /repo/infra/server/setup.sh > /dev/null 2>&1 || fail "the setup with the certificate"
expect "setup: 0 changes" "$(server /repo/infra/server/setup.sh 2>&1)" "the next setup changes nothing"
make_settings

# Two versions of the stand-in, with the PM2 files of the product.
server bash -c 'set -e
  for version in first second; do
    release="/opt/xnurse/releases/$version"
    mkdir -p "$release"/{apps/api/src,apps/site/node_modules/next/dist/bin,tools/tooling,infra}
    cp -r /repo/infra/server "$release/infra/server"
    cp /repo/.bun-version "$release/"
    cp /repo/infra/server/test/stand-in/serve.ts "$release/apps/api/src/"
    cp /repo/infra/server/test/stand-in/next.cjs "$release/apps/site/node_modules/next/dist/bin/next"
    echo "{\"name\":\"next\"}" > "$release/apps/site/node_modules/next/package.json"
    echo "{}" > "$release/apps/site/package.json"
    : > "$release/tools/tooling/application-runtime.cjs"
  done
  ln -sfn /opt/xnurse/releases/second /opt/xnurse/current
  ln -sfn /opt/xnurse/releases/first /opt/xnurse/former
  systemctl start xnurse-api xnurse-site'

expect "active" "$(server systemctl is-active xnurse-panel xnurse-panel-agent | sort -u)" "the panel and its agent run"
listen="$(server ss -Hltn 'sport = :8090')"
expect "127.0.0.1:8090" "$listen" "the panel listens on the local address"
if server runuser -u xnurse-api -- curl -s --unix-socket /run/xnurse-panel/agent.sock http://agent/snapshot > /dev/null; then
  fail "another service reaches the agent"
fi
pass "no other service reaches the agent"

port="$(docker port "$name-server" 443/tcp | sed 's/.*://')"
# The browser accepts only the certificate made above.
pin="$(server bash -c "openssl x509 -in $site/fullchain.pem -pubkey -noout | openssl pkey -pubin -outform der | openssl dgst -sha256 -binary | base64")"
password="$(openssl rand -hex 12)"
link="$(server /usr/local/sbin/xnurse-panel-link owner@example.test)"

server "$bun" /repo/infra/server/test/load.mjs 60 10 > "/tmp/$name.load" &
visitors=$!
cd "$root"
PANEL_PORT="$port" PANEL_PIN="$pin" PANEL_LINK="$link" PANEL_PASSWORD="$password" PANEL_SERVER="$name-server" \
  PANEL_LOAD="/tmp/$name.load" PANEL_SHOTS="${PANEL_SHOTS:-}" bun infra/server/test/panel-drill.ts
wait "$visitors"

log="$(server journalctl -u xnurse-panel -u xnurse-panel-agent --no-pager -o cat)"
expect "action stop-api asked" "$log" "the journal has the actions"
if server grep -rq "$password" /var/lib/xnurse-panel; then fail "the password is kept"; fi
case "$log" in *"$password"* | *"${link#*#}"*) fail "the journal has a secret" ;; esac
expect "Currently failed" "$(server fail2ban-client status xnurse-panel)" "fail2ban reads the panel"
server systemctl restart xnurse-panel
expect '"general.keepalive": 45' "$(server cat /etc/xnurse/nginx.json)" "the values of nginx are kept"
server /repo/infra/server/setup.sh > /dev/null 2>&1 || fail "the setup after the panel"
expect "keepalive_timeout 45s;" "$(server cat /etc/nginx/conf.d/xnurse-limits.conf)" "the next setup keeps them"
expect "setup: 0 changes" "$(server /repo/infra/server/setup.sh 2>&1)" "and then it changes nothing"
echo "panel drill: every check passed"
