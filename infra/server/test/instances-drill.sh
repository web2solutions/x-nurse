#!/usr/bin/env bash
# 035/AC-016.1, AC-016.2 (T-037): the real API under PM2 and the real site behind its socket, with nginx and
# PostgreSQL, in a disposable Ubuntu 24.04: a release under load, a killed instance, a version that
# ends when it starts, and a stop with an open request. Needs Docker. It removes what it creates.
# Usage: infra/server/test/instances-drill.sh
set -euo pipefail

# shellcheck source=infra/server/test/lab.sh
. "$(dirname "$0")/lab.sh"

bun=/opt/xnurse/bun/current/bun
instances() { server /repo/infra/server/instances.sh "$@" 2>&1; }
# A start of the services takes seconds. The check itself asks for instances that stay up.
until_ready() {
  local answer
  for _ in $(seq 15); do if answer="$(instances check)"; then break; fi; sleep 2; done
  echo "$answer"
}
current() { server ln -sfn "/opt/xnurse/releases/$1" /opt/xnurse/current; }
load() { server "$bun" /repo/infra/server/test/load.mjs "$1" 20; }
slow() { server "$bun" /repo/infra/server/test/slow-post.mjs "$1"; }
ids() { # ids SERVICE: the process ids of its instances
  server runuser -u "xnurse-$1" -- env -i "HOME=/var/lib/xnurse-$1" "PM2_HOME=/var/lib/xnurse-$1/pm2" \
    "$bun" /opt/xnurse/pm2/current/node_modules/pm2/bin/pm2 pid "$1" | tr '\n' ' '
}

echo "== build"
# The product comes from the package of the release (T-017), built from the working tree. The commit
# is an example, and so are the addresses: the drill opens no page of them.
commit="$(printf 'a%.0s' $(seq 40))"
build_package "$commit" &
build=$!
start_server --sysctl net.ipv4.tcp_migrate_req=1 -v "$name:/package:ro"
started
server bash -c 'mkdir -p -m 700 /root/.ssh && ssh-keygen -q -t ed25519 -N "" -f /tmp/key && cp /tmp/key.pub /root/.ssh/authorized_keys'
out="$(server /repo/infra/server/setup.sh 2>&1)" || { printf '%s\n' "$out" >&2; fail "setup"; }
expect "enabled" "$(server systemctl is-enabled xnurse-api xnurse-site.socket | sort -u)" "the API and the socket of the site start with the server"
expect "inactive" "$(server systemctl is-active xnurse-api || true)" "nothing runs before the first release"
wait "$build" || fail "the product was not built"
server bash -c "cd /package && sha256sum --check --quiet --strict xnurse-$commit.tar.zst.sha256 \
  && tar --zstd -C /opt/xnurse/releases -xf xnurse-$commit.tar.zst && cd /opt/xnurse/releases \
  && grep -qx $commit $commit/RELEASE && mv $commit first && ls -l /package | grep zst"
pass "the package was built, matches its checksum, and names its commit"

make_settings
server bash -c 'set -e
  set -a; . /etc/xnurse/migrate.env; set +a
  export PATH=/opt/xnurse/bun/current:$PATH HOME=/root
  export NAME_GUARD_FILE=/etc/xnurse/name-guard
  cd /opt/xnurse/releases/first && { bun run db:migrate && bun run seed; } > /tmp/seed.log 2>&1 || { tail -n 20 /tmp/seed.log; exit 1; }'
expect "true" "$(server bash -c "cd / && sudo -u postgres psql -qtA xnurse -c 'select (count(*) > 300)::text from products'")" \
  "the package migrates the database and loads the catalog, without a development dependency"
# The other versions are the same product. `broken` ends when it starts, `mute` never answers.
server bash -c 'cd /opt/xnurse/releases && for version in second broken mute; do
    mkdir "$version" && for entry in first/* first/.[a-z]*; do ln -s "../$entry" "$version/"; done
    rm "$version/infra" && cp -r first/infra "$version/infra"
    rm "$version/apps" && mkdir "$version/apps" && cp -r first/apps/api "$version/apps/api"
    ln -s ../../first/apps/site "$version/apps/site"
  done
  # A site that starts slowly: PM2 must not end the former one before this one answers by itself.
  sed -i "s/^require(process.argv\[1\]);/setTimeout(() => require(process.argv[1]), 4000);/" second/infra/server/pm2/site.cjs
  grep -q "4000" second/infra/server/pm2/site.cjs
  echo "throw new Error(\"broken on purpose\");" > broken/apps/api/src/serve.ts
  echo "setInterval(() => {}, 1000);" > mute/apps/api/src/serve.ts'

# As `xnurse-release` does: each version has a directory for its public pages (039/FR-001).
server bash -c 'set -e
  install -d -m 755 -o xnurse-site -g xnurse-site /var/lib/xnurse-site/pages /var/lib/xnurse-site/pages/{first,second}
  for version in first second; do ln -sfn "/var/lib/xnurse-site/pages/$version" "/opt/xnurse/releases/$version/pages"; done'

echo "== first start"
current first
expect "is not running" "$(instances check || true)" "the check starts no PM2 of its own"
if server ls /var/lib/xnurse-api >/dev/null 2>&1; then fail "the check starts no PM2 of its own"; fi
server systemctl start xnurse-api xnurse-site.socket
expect "every instance runs first" "$(until_ready)" "two instances of the API answer through nginx, and the site at its socket"
ready=$((SECONDS + 900))
until server jq -e '.complete and .running == null' /opt/xnurse/releases/first/pages/.state.json >/dev/null 2>&1; do
  [ "$SECONDS" -lt "$ready" ] || fail "the pages of the first version were not made"
  sleep 3
done
expect "0 failures" "$(server jq -r '"\(.pages) pages, \(.failures | length) failures"' /opt/xnurse/releases/first/pages/.state.json)" \
  "the program makes every page"

echo "== a release under load (AC-016.1)"
load 60 > /tmp/"$name".load &
visitors=$!
slow 35 > /tmp/"$name".slow &
photo=$!
slow 300 > /tmp/"$name".hung &
hung=$!
sleep 2
before="$(ids api)"
expect "the new version answers" "$(instances try /opt/xnurse/releases/second)" "the new version is tried beside the one in use"
[ "$before" = "$(ids api)" ] || fail "the trial changed an instance in use"
pass "the trial changed nothing in use"
current second
start=$SECONDS
expect "done" "$(instances reload)" "the instances are replaced in $((SECONDS - start)) s, with a request of 35 s and a hung one"
expect "every instance runs second" "$(instances check)" "every instance runs the new version"
wait "$visitors" "$photo" "$hung"
cat /tmp/"$name".load /tmp/"$name".slow /tmp/"$name".hung
expect '"failures":{}' "$(cat /tmp/"$name".load)" "no request failed"
expect "status 4" "$(cat /tmp/"$name".slow)" "the request of 35 s was answered by the former instance"
expect "cut" "$(cat /tmp/"$name".hung)" "the hung request was cut"

echo "== a killed instance (AC-016.2)"
before="$(ids api)"
server kill -9 "${before%% *}"
for _ in $(seq 20); do server curl -sf -o /dev/null http://127.0.0.1:8081/v1/health || fail "the other instance answers"; done
pass "the other instance answers"
sleep 3
[ "$before" != "$(ids api)" ] || fail "a new instance starts"
expect "every instance runs second" "$(instances check)" "a new instance starts by itself"

echo "== a version that does not work (AC-006.1)"
before="$(ids api)"
expect "new api" "$(instances try /opt/xnurse/releases/broken || true)" "the trial refuses a version that ends when it starts"
expect "does not answer" "$(instances try /opt/xnurse/releases/mute || true)" "the trial refuses a version that never answers"
[ "$before" = "$(ids api)" ] || fail "a refused trial changed an instance in use"
if server ss -Hltn | grep -qE ':(9788|4100) '; then fail "a refused trial left its instance"; fi
pass "both leave the instances in use, and nothing else"
current broken
instances reload >/dev/null || true
expect "instances.sh:" "$(instances check || true)" "the check sees what PM2 does not"
current second
start=$SECONDS
instances reload >/dev/null
expect "every instance runs second" "$(instances check)" "the former version is back in $((SECONDS - start)) s"
[ $((SECONDS - start)) -le 30 ] || fail "the return takes at most 30 s (NFR-002)"

echo "== the list of sites (AC-016.3)"
server sed -i 's/^SITE_INTERNAL_URL=.*/SITE_INTERNAL_URL=http:\/\/127.0.0.1:3101/' /etc/xnurse/api.env
expect "must be the socket of the site" "$(instances check || true)" "the check refuses another address of the site"
server sed -i 's/^SITE_INTERNAL_URL=.*/SITE_INTERNAL_URL=http:\/\/127.0.0.1:3100/' /etc/xnurse/api.env

echo "== a stop"
slow 5 > /tmp/"$name".slow &
photo=$!
sleep 1
server systemctl stop xnurse-api
wait "$photo"
expect "status 4" "$(cat /tmp/"$name".slow)" "a stop answers the open request"
server systemctl start xnurse-api
expect "every instance" "$(until_ready)" "the service starts again"
server systemctl show -p MemoryCurrent xnurse-api | grep .
echo "== the memory of the site (035/FR-016)"
server rm -f /opt/xnurse/current/pages/.state.json
server systemctl restart xnurse-site
sleep 15
server systemctl show -p MemoryCurrent -p MemoryPeak xnurse-site | sed 's/^/program up: /'
server bash -c 'ps -o rss=,args= -u xnurse-site,xnurse-api | grep -iE "pm2|god|next|site" | cut -c 1-120'
# As it stayed before, always up: the same program once every page is made.
until server jq -e '.complete and .running == null' /opt/xnurse/current/pages/.state.json >/dev/null 2>&1; do sleep 3; done
sleep 20
server systemctl show -p MemoryCurrent xnurse-site | sed 's/^/at rest: /'
server bash -c 'ps -o rss= -u xnurse-site' | sed 's/^/at rest, resident KB: /'
ended=$((SECONDS + 600))
until [ "$(server systemctl is-active xnurse-site || true)" = inactive ]; do
  [ "$SECONDS" -lt "$ended" ] || fail "the program did not end for lack of work"
  sleep 5
done
[ -z "$(server ps -o pid= -u xnurse-site)" ] || fail "a program of the site stayed"
server systemctl show -p MemoryCurrent xnurse-site.socket xnurse-site-proxy | grep . | sed 's/^/idle: /'
pass "no program of the site stays up"
expect "x-nurse API listening" "$(server journalctl -u xnurse-api --no-pager)" "the output of the instances is in the journal"
if server bash -c 'secret="$(sed -n s/^JOB_SECRET=//p /etc/xnurse/api.env)"; grep -rqF "$secret" /var/lib/xnurse-api || journalctl | grep -qF "$secret"'; then
  fail "PM2 keeps a secret"
fi
pass "neither PM2 nor the journal holds a secret"
rm -f /tmp/"$name".*
echo "instances drill: every check passed"
