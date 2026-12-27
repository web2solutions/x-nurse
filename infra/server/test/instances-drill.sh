#!/usr/bin/env bash
# 035/AC-016.1, AC-016.2 (T-037): the real API and site, under PM2 and systemd, behind nginx, with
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
docker volume create "$name" >/dev/null
(cd "$root" && git ls-files -co --exclude-standard -z | COPYFILE_DISABLE=1 tar --no-xattrs --null -T - -cf - 2>/dev/null) \
  | docker run --rm -i -v "$name:/package" -e VITE_API_URL=https://api.example.test \
    -e VITE_SITE_URL=https://example.test -e VITE_BASE=/app/ -e NEXT_PUBLIC_API_URL=https://api.example.test \
    -e NEXT_PUBLIC_APP_URL=https://example.test/app -e NEXT_PUBLIC_SITE_URL=https://example.test \
    oven/bun:"$(cat "$root/.bun-version")" bash -c "set -e
      { apt-get -qq update && apt-get -qq install -y zstd; } >/dev/null 2>&1
      mkdir /source && tar -C /source -xf - && /source/infra/server/package.sh /source $commit /package >/tmp/log 2>&1 \
        || { tail -n 30 /tmp/log; exit 1; }
      tail -n 1 /tmp/log" &
build=$!
start_server --sysctl net.ipv4.tcp_migrate_req=1 -v "$name:/package:ro"
started
server bash -c 'mkdir -p -m 700 /root/.ssh && ssh-keygen -q -t ed25519 -N "" -f /tmp/key && cp /tmp/key.pub /root/.ssh/authorized_keys'
out="$(server /repo/infra/server/setup.sh 2>&1)" || { printf '%s\n' "$out" >&2; fail "setup"; }
expect "enabled" "$(server systemctl is-enabled xnurse-api xnurse-site | sort -u)" "both units start with the server"
expect "inactive" "$(server systemctl is-active xnurse-api || true)" "nothing runs before the first release"
wait "$build" || fail "the product was not built"
server bash -c "cd /package && sha256sum --check --quiet --strict xnurse-$commit.tar.zst.sha256 \
  && tar --zstd -C /opt/xnurse/releases -xf xnurse-$commit.tar.zst && cd /opt/xnurse/releases \
  && grep -qx $commit $commit/RELEASE && mv $commit first && ls -l /package | grep zst"
pass "the package was built, matches its checksum, and names its commit"

# The secrets are made in the container and never printed.
server bash -c 'set -e
  owner="$(openssl rand -hex 24)"; api="$(openssl rand -hex 24)"
  cd / && sudo -u postgres psql -qv ON_ERROR_STOP=1 >/dev/null <<< "
    CREATE ROLE xnurse_owner LOGIN CREATEROLE BYPASSRLS PASSWORD '"'"'$owner'"'"';
    CREATE DATABASE xnurse OWNER xnurse_owner;"
  base="APP_ENV=production
DATABASE_URL=postgres://xnurse_api:$api@127.0.0.1:5432/xnurse"
  (umask 077; printf "%s\n" "$base" "MIGRATION_DATABASE_URL=postgres://xnurse_owner:$owner@127.0.0.1:5432/xnurse" > /etc/xnurse/migrate.env)
  refresh="$(openssl rand -hex 32)"
  install -m 640 -g xnurse-api /dev/null /etc/xnurse/api.env
  cat > /etc/xnurse/api.env <<< "$base
ACCESS_TOKEN_SECRET=$(openssl rand -hex 32)
OPERATOR_SECRET_KEY=$(openssl rand -base64 32)
HEALTH_FIELD_KEYS=k1:$(openssl rand -base64 32)
JOB_SECRET=$(openssl rand -hex 32)
SITE_URL=https://example.test
SITE_INTERNAL_URL=http://127.0.0.1:3100
SITE_REFRESH_SECRET=$refresh
APP_ORIGIN=https://example.test
BACKOFFICE_ORIGIN=https://office.example.test
ALLOWED_ORIGINS=https://example.test,https://office.example.test
CLIENT_ADDRESS_HEADER=x-real-ip
SMTP_HOST=127.0.0.1
MAIL_FROM=no-reply@example.test
SECURITY_MAIL_TO=owner@example.test"
  install -m 640 -g xnurse-site /dev/null /etc/xnurse/site.env
  printf "%s\n" APP_ENV=production API_ORIGIN=http://127.0.0.1:8788 "SITE_REFRESH_SECRET=$refresh" > /etc/xnurse/site.env
  set -a; . /etc/xnurse/migrate.env; set +a
  export PATH=/opt/xnurse/bun/current:$PATH HOME=/root
  echo "a name that no record has" > /etc/xnurse/name-guard; export NAME_GUARD_FILE=/etc/xnurse/name-guard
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

echo "== first start"
current first
expect "is not running" "$(instances check || true)" "the check starts no PM2 of its own"
if server ls /var/lib/xnurse-api >/dev/null 2>&1; then fail "the check starts no PM2 of its own"; fi
server systemctl start xnurse-api xnurse-site
expect "every instance runs first" "$(until_ready)" "two instances of the API and one of the site answer through nginx"

echo "== a release under load (AC-016.1)"
load 60 > /tmp/"$name".load &
visitors=$!
slow 35 > /tmp/"$name".slow &
photo=$!
slow 300 > /tmp/"$name".hung &
hung=$!
sleep 2
before="$(ids api)$(ids site)"
expect "the new version answers" "$(instances try /opt/xnurse/releases/second)" "the new version is tried beside the one in use"
[ "$before" = "$(ids api)$(ids site)" ] || fail "the trial changed an instance in use"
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
before="$(ids api)$(ids site)"
expect "new api" "$(instances try /opt/xnurse/releases/broken || true)" "the trial refuses a version that ends when it starts"
expect "does not answer" "$(instances try /opt/xnurse/releases/mute || true)" "the trial refuses a version that never answers"
[ "$before" = "$(ids api)$(ids site)" ] || fail "a refused trial changed an instance in use"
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
expect "must list every instance" "$(instances check || true)" "the check refuses a list without an instance"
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
server systemctl show -p MemoryCurrent xnurse-api xnurse-site | grep .
expect "x-nurse API listening" "$(server journalctl -u xnurse-api --no-pager)" "the output of the instances is in the journal"
if server bash -c 'secret="$(sed -n s/^JOB_SECRET=//p /etc/xnurse/api.env)"; grep -rqF "$secret" /var/lib/xnurse-api || journalctl | grep -qF "$secret"'; then
  fail "PM2 keeps a secret"
fi
pass "neither PM2 nor the journal holds a secret"
rm -f /tmp/"$name".*
echo "instances drill: every check passed"
