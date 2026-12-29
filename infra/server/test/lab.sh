#!/usr/bin/env bash
# 035/T-004, T-037: the disposable Ubuntu 24.04 of the drills in this directory. They source it.
# It removes every container, network, and volume that it creates. With DRILL_KEEP=1 they stay, to
# look at a failure.

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd -P)"
name="xnurse-drill-$$"
image=xnurse-drill
subnet6="fd35:$(printf '%x' $(($$ % 65535))):1::"

cleanup() {
  [ -z "${DRILL_KEEP:-}" ] || { echo "kept: $name"; return; }
  docker rm -f "$name-server" "$name-client" "$name-build" >/dev/null 2>&1 || true
  docker network rm "$name" >/dev/null 2>&1 || true
  docker volume rm "$name" >/dev/null 2>&1 || true
}
trap cleanup EXIT

server() { docker exec "$name-server" "$@"; }
pass() { echo "ok: $1"; }
fail() { echo "FAILED: $1" >&2; exit 1; }
expect() { # expect TEXT OUTPUT MESSAGE
  case "$2" in *"$1"*) pass "$3" ;; *) printf '%s\n' "$2" >&2; fail "$3" ;; esac
}
started() {
  server bash -c 'until systemctl is-system-running 2>/dev/null | grep -qE "running|degraded"; do sleep 0.5; done'
}

# start_server [OPTION...]: the options go to `docker run`.
start_server() {
  docker build -q -t "$image" "$root/infra/server/test" >/dev/null
  docker network create --ipv6 --subnet "$subnet6/64" "$name" >/dev/null
  # systemd needs a cgroup it can write, and mounts. The network rules stay in the container's own
  # network. No --privileged: it would let a drill change the memory settings of the host.
  docker run -d --name "$name-server" --network "$name" --network-alias server --cgroupns private \
    --security-opt writable-cgroups=true --security-opt apparmor=unconfined \
    --cap-add SYS_ADMIN --cap-add NET_ADMIN --cap-add SYS_RESOURCE --cap-add SYS_PTRACE \
    --tmpfs /run --tmpfs /tmp --tmpfs /run/lock "$@" \
    -v "$root/infra:/repo/infra:ro" -v "$root/.bun-version:/repo/.bun-version:ro" \
    -v "$root/packages/ui/src/components/kit:/repo/packages/ui/src/components/kit:ro" \
    -v "$root/packages/domain/src/totp.ts:/repo/packages/domain/src/totp.ts:ro" "$image" >/dev/null
  # systemd shares the mounts of a real server, and not those of a container. Without it, a service
  # that loads credentials starts with none.
  server mount --make-rshared /
}

# build_package COMMIT: the package of a release (T-017), built from the working tree, in the volume of
# the drill. The commit is an example, and so are the addresses: a drill opens no page of them.
build_package() {
  docker volume create "$name" >/dev/null
  (cd "$root" && git ls-files -co --exclude-standard -z | COPYFILE_DISABLE=1 tar --no-xattrs --null -T - -cf - 2>/dev/null) \
    | docker run --rm -i --name "$name-build" -v "$name:/package" -e VITE_API_URL=https://api.example.test \
      -e VITE_SITE_URL=https://example.test -e VITE_BASE=/app/ -e NEXT_PUBLIC_API_URL=https://api.example.test \
      -e NEXT_PUBLIC_APP_URL=https://example.test/app -e NEXT_PUBLIC_SITE_URL=https://example.test \
      oven/bun:"$(cat "$root/.bun-version")" bash -c "set -e
        { apt-get -qq update && apt-get -qq install -y zstd; } >/dev/null 2>&1
        mkdir /source && tar -C /source -xf - && /source/infra/server/package.sh /source $1 /package >/tmp/log 2>&1 \
          || { tail -n 30 /tmp/log; exit 1; }
        tail -n 1 /tmp/log"
}

# The secrets are made in the container and never printed.
make_settings() {
# The automatic release would bring the version of main into the drill.
server xnurse-update off > /dev/null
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
REDIS_URL=redis+unix:///run/redis/redis-server.sock
SMTP_HOST=127.0.0.1
MAIL_FROM=no-reply@example.test
SECURITY_MAIL_TO=owner@example.test"
  install -m 640 -g xnurse-site /dev/null /etc/xnurse/site.env
  printf "%s\n" APP_ENV=production API_ORIGIN=http://127.0.0.1:8788 "SITE_REFRESH_SECRET=$refresh" > /etc/xnurse/site.env
  install -m 640 -g xnurse-api /dev/null /etc/xnurse/name-guard
  echo "a name that no record has" > /etc/xnurse/name-guard'
}
