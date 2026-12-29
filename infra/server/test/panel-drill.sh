#!/usr/bin/env bash
# 035/AC-017.1 to AC-017.5 (T-038): the real panel, behind the real nginx and with a real PM2, in a
# disposable Ubuntu 24.04, driven by a browser. The product is a stand-in, because instances-drill.sh
# already replaces the real one under load. Needs Docker. It removes what it creates.
# Usage: infra/server/test/panel-drill.sh
set -euo pipefail

# shellcheck source=infra/server/test/lab.sh
. "$(dirname "$0")/lab.sh"

# shellcheck source=infra/server/test/panel-lab.sh
. "$(dirname "$0")/panel-lab.sh"

server "$bun" /repo/infra/server/test/load.mjs 60 10 > "/tmp/$name.load" &
visitors=$!
cd "$root"
PANEL_PORT="$port" PANEL_PIN="$pin" PANEL_LINK="$link" PANEL_PASSWORD="$password" PANEL_SERVER="$name-server" \
  PANEL_LOAD="/tmp/$name.load" PANEL_SHOTS="${PANEL_SHOTS:-}" bun infra/server/test/panel-drill.ts
wait "$visitors"
[ "$(server systemctl show xnurse-update.service -p ExecMainStartTimestampMonotonic --value)" = 0 ] || fail "the panel laboratory on/off control invoked the automatic updater"
pass "real update on/off and rollback completed without an automatic network update"

log="$(server journalctl -u xnurse-panel -u xnurse-panel-agent --no-pager -o cat)"
expect "action stop-api asked" "$log" "the journal has the actions"
case "$log$(server cat /tmp/outside.json)" in *_example_of_the_drill*) fail "a key was written" ;; esac
expect "chain input" "$(server nft list table inet xnurse_guard)" "the firewall has the table of the panel"
if server grep -rq "$password" /var/lib/xnurse-panel /var/lib/xnurse-panel-agent; then fail "the password is kept"; fi
case "$log" in *"$password"* | *"${link#*#}"*) fail "the journal has a secret" ;; esac
expect "Currently failed" "$(server fail2ban-client status xnurse-panel)" "fail2ban reads the panel"
server systemctl restart xnurse-panel
expect '"general.keepalive": 45' "$(server cat /etc/xnurse/nginx.json)" "the values of nginx are kept"
server /repo/infra/server/setup.sh > /dev/null 2>&1 || fail "the setup after the panel"
expect "keepalive_timeout 45s;" "$(server cat /etc/nginx/conf.d/xnurse-limits.conf)" "the next setup keeps them"
expect "setup: 0 changes" "$(server /repo/infra/server/setup.sh 2>&1)" "and then it changes nothing"
server systemctl start xnurse-backup || fail "the daily copy"
expect ".dump.age" "$(server ls /var/lib/xnurse/backups)" "the daily copy is made"
expect "active" "$(server systemctl is-active xnurse-backup.timer)" "it repeats every day"
probe="$(server curl -s -o /dev/null -w '%{http_code} %{size_download}' --cacert /etc/letsencrypt/live/x-coach.app/fullchain.pem \
  --resolve x-coach.app:443:127.0.0.1 https://x-coach.app/.env)"
case "$probe" in "404 "???) pass "nginx refuses the names that robots ask for" ;; *) fail "robots: $probe" ;; esac
expect "0" "$(server grep -c "xnurse-load\|^127.0.0.2" /var/log/nginx/xnurse.log || true)" "the load is not in the log of the visitors"
expect "Currently banned:	0" "$(server fail2ban-client status xnurse-limits)" "no address was closed"
# 038/AC-004.1: the line that ends a storm shows an older error. It counts, once, with the real journal,
# although a newer error came before it and the agent started again between the two.
faults() {
  server "$bun" -e 'const { Database } = require("bun:sqlite");
    const file = new Database("/var/lib/xnurse-panel-agent/panel.db", { readonly: true });
    console.log(file.query("SELECT coalesce(sum(count), 0) AS count FROM fault").get().count);'
}
count_is() {
  for _ in $(seq 30); do
    [ "$(faults)" = "$1" ] && { pass "$2"; return; }
    sleep 1
  done
  fail "$2: $(faults) in place of $1"
}
asks() { server curl -sk -o /dev/null --resolve api.x-coach.app:443:127.0.0.1 "https://api.x-coach.app$1"; }
sleep 3
first="$(faults)"
asks /v1/broken
count_is "$((first + 1))" "a new error counts once"
server systemctl restart xnurse-panel-agent
asks /v1/late
count_is "$((first + 50))" "the late line of a storm counts after the agent started again"
server systemctl restart xnurse-panel-agent
sleep 8
count_is "$((first + 50))" "and no line counts twice"
echo "panel drill: every check passed"
