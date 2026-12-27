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
  docker rm -f "$name-server" "$name-client" >/dev/null 2>&1 || true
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
    -v "$root/infra:/repo/infra:ro" -v "$root/.bun-version:/repo/.bun-version:ro" "$image" >/dev/null
}
