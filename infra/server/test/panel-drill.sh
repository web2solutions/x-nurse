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
docker run -d --name "$name-client" --network "$name" "$image" sleep infinity >/dev/null
started
# The panel toggles the real update marker. Its timer must never fetch main during
# that brief on/off window; updater behavior has its own setup/release drills.
server install -d -m 755 /etc/systemd/system/xnurse-update.timer.d
server install -m 644 /repo/infra/server/test/panel-update.timer.conf /etc/systemd/system/xnurse-update.timer.d/90-panel-lab.conf
server bash -c 'mkdir -p -m 700 /root/.ssh && ssh-keygen -q -t ed25519 -N "" -f /tmp/key && cp /tmp/key.pub /root/.ssh/authorized_keys'
out="$(server /repo/infra/server/setup.sh 2>&1)" || { printf '%s\n' "$out" >&2; fail "setup"; }
server bash -c 'for name in painel.x-coach.app x-coach.app api.x-coach.app office.x-coach.app; do
    site="/etc/letsencrypt/live/$name"; mkdir -p "$site"
    openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -days 90 -subj "/CN=$name" \
      -addext "subjectAltName=DNS:$name" -keyout "$site/privkey.pem" -out "$site/fullchain.pem" 2>/dev/null
  done'
server /repo/infra/server/setup.sh > /dev/null 2>&1 || fail "the setup with the certificate"
expect "setup: 0 changes" "$(server /repo/infra/server/setup.sh 2>&1)" "the next setup changes nothing"
server unshare --net "$bun" /repo/infra/server/test/guard-open-drill.ts
make_settings
[ -z "$(server systemctl show xnurse-update.timer -p TimersMonotonic --value)" ] || fail "the panel laboratory retained a monotonic update trigger"
expect "2099-01-01" "$(server systemctl show xnurse-update.timer -p TimersCalendar --value)" "the real update timer waits for the laboratory calendar"
[ "$(server systemctl show xnurse-update.service -p ExecMainStartTimestampMonotonic --value)" = 0 ] || fail "the panel laboratory already ran the automatic updater"

# A role and a table that stand for the product, for the slow statements (AC-017.11).
server bash -c 'cd / && runuser -u postgres -- psql -qX -d xnurse -v ON_ERROR_STOP=1 -c "
  CREATE ROLE lab_product; CREATE TABLE lab_people AS SELECT 1 AS id; GRANT SELECT ON lab_people TO lab_product"'

# What a copy needs (FR-007). The table of the migrations stands for the ones of the product.
server bash -c 'cd / && runuser -u postgres -- psql -qX -d xnurse -v ON_ERROR_STOP=1 -c "
  CREATE TABLE \"SequelizeMeta\" AS SELECT 1 AS name; CREATE TABLE products AS SELECT 1 AS id"'
server bash -c 'set -e
  password="$(openssl rand -hex 24)"
  cd / && runuser -u postgres -- psql -qX -v ON_ERROR_STOP=1 <<< "CREATE ROLE xnurse_backup LOGIN BYPASSRLS PASSWORD '"'"'$password'"'"'; GRANT pg_read_all_data TO xnurse_backup;"
  key="$(age-keygen 2>/dev/null | age-keygen -y)"
  (umask 077; printf "%s\n" PGHOST=127.0.0.1 PGUSER=xnurse_backup "PGPASSWORD=$password" PGDATABASE=xnurse \
    BACKUP_DIR=/var/lib/xnurse/backups "AGE_RECIPIENT=$key" RCLONE_TARGET=none > /etc/xnurse/backup.env)'

# What a visitor of the product may read, and what nobody may see here (AC-017.15).
server bash -c 'cd / && runuser -u postgres -- psql -qX -d xnurse -v ON_ERROR_STOP=1 -c "
  CREATE ROLE app_public;
  CREATE TABLE lab_foods (id int PRIMARY KEY, name text, notes jsonb, retired boolean DEFAULT false);
  INSERT INTO lab_foods SELECT n, \$\$Food, \$\$ || n, NULL, n = 60 FROM generate_series(1, 60) n;
  ALTER TABLE lab_foods ENABLE ROW LEVEL SECURITY;
  CREATE POLICY lab_read ON lab_foods FOR SELECT TO app_public USING (NOT retired);
  GRANT SELECT ON lab_foods TO app_public;
  CREATE TABLE lab_profiles AS SELECT 1 AS id, \$\$ana@example.test\$\$ AS mail"'

# The program of the load checks the certificates, so the server trusts the ones made above. An example key
# signs the orders in place of GitHub (AC-017.17).
server bash -c 'set -e
  for name in x-coach.app api.x-coach.app painel.x-coach.app; do
    cp "/etc/letsencrypt/live/$name/fullchain.pem" "/usr/local/share/ca-certificates/$name.crt"
  done
  update-ca-certificates > /dev/null 2>&1
  echo "127.0.0.1 painel.x-coach.app" >> /etc/hosts'
docker exec -d "$name-server" "$bun" /repo/infra/server/test/sign-order.ts

# Linear and GitHub (040/FR-012, FR-014). The keys arrive as the ones of the owner, by the input.
docker exec -d "$name-server" "$bun" /repo/infra/server/test/stand-in/outside.ts
server bash -c 'set -e
  for unit in outside agent; do mkdir -p "/etc/systemd/system/xnurse-panel-$unit.service.d"; done
  printf "[Service]\nEnvironment=OUTSIDE_LINEAR=http://127.0.0.1:8098/linear OUTSIDE_GITHUB=http://127.0.0.1:8098/github\n" \
    > /etc/systemd/system/xnurse-panel-outside.service.d/drill.conf
  printf "[Service]\nEnvironment=TICKETS_EVERY=5 NOTICE_AFTER=20\n" > /etc/systemd/system/xnurse-panel-agent.service.d/drill.conf
  systemctl daemon-reload
  systemctl restart xnurse-panel-agent
  printf lin_api_example_of_the_drill | /usr/local/sbin/xnurse-secret LINEAR_API_KEY
  printf ghp_example_of_the_drill | /usr/local/sbin/xnurse-secret GITHUB_ACTIONS_KEY' > /dev/null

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
    mkdir -p "$release/apps/web/dist" && echo app > "$release/apps/web/dist/index.html"
  done
  ln -sfn /opt/xnurse/releases/second /opt/xnurse/current
  ln -sfn /opt/xnurse/releases/first /opt/xnurse/former
  systemctl start xnurse-api xnurse-site'

expect "active" "$(server systemctl is-active xnurse-panel xnurse-panel-agent xnurse-panel-outside xnurse-pg-view | sort -u)" "the four programs of the panel run"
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

# What lasts for five minutes becomes an issue, so this problem begins now (040/AC-012.1).
server systemctl stop postfix@-
# The lab sends nothing to the outside service, so its queue keeps every message (040/AC-016.2).
server postconf -e 'defer_transports = smtp, relay'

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
