#!/usr/bin/env bash
# ZAP baseline (OWASP passive scan) of the three front ends — XNU-70 fatia 2 (decision 0019;
# asvs-l2.md guard row G-11). The API boots only so the site renders real pages; the scan
# targets are the site (Next), the app (Vite) and the backoffice (Vite).
#
# Subcommands:
#   services   start the job Postgres and Mailpit (idempotent; CI only)
#   migrate    run the migrations against MIGRATION_DATABASE_URL and import the guides into
#              DATABASE_URL, so the scan reads real pages (035/T-035)
#   pull       fetch the scanner image before either scan starts
#   build      production-build the site (Next, webpack) and the two Vite apps
#   serve      boot the API and the three front ends in the background (idempotent)
#   verify     keep the Bun parent alive while all three targets are scanned
#   scan NAME  ZAP baseline against site | web | backoffice | all; fails on FAIL alerts
#   stop       stop the booted processes and remove the job containers
#
# Ports, database URLs and the image are env-overridable so the same script runs in
# CircleCI and on a developer machine. WARN alerts never fail the step: the known
# header gaps stay Planned under 005/T-029 and 003/T-101; the gate is FAIL-level only
# ("No high ZAP alerts", XNU-70 done-when).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# Note: tools/toolchain/environment.sh is sourced only inside migrate/build (engineering
# commands, which want the Bun runtime guard). The production servers in serve() must never
# inherit its NODE_OPTIONS guard, so this script keeps it out of the top-level environment.

API_PORT="${API_PORT:-8788}"
SITE_PORT="${SITE_PORT:-3410}"
WEB_PORT="${WEB_PORT:-3411}"
BACKOFFICE_PORT="${BACKOFFICE_PORT:-3412}"
POSTGRES_PORT="${POSTGRES_PORT:-5432}"
MAILPIT_PORT="${MAILPIT_PORT:-8025}"
ZAP_IMAGE="${ZAP_IMAGE:-ghcr.io/zaproxy/zaproxy:stable}"
ZAP_MINUTES="${ZAP_MINUTES:-3}"
REPORTS="$ROOT/zap-reports"
API_ORIGIN="${API_ORIGIN:-http://127.0.0.1:${API_PORT}}"

require_env() {
  : "${MIGRATION_DATABASE_URL:?set MIGRATION_DATABASE_URL}"
  : "${DATABASE_URL:?set DATABASE_URL}"
  : "${ACCESS_TOKEN_SECRET:?set ACCESS_TOKEN_SECRET}"
  : "${OPERATOR_SECRET_KEY:?set OPERATOR_SECRET_KEY}"
  : "${HEALTH_FIELD_KEYS:?set HEALTH_FIELD_KEYS}"
  : "${JOB_SECRET:?set JOB_SECRET}"
}

pidfile() { echo "/tmp/xnu-zap-$1.pid"; }
logfile() { echo "/tmp/xnu-zap-$1.log"; }

wait_http() {
  local name="$1" url="$2" deadline=$((SECONDS + $3))
  local remaining
  while true; do
    remaining=$((deadline - SECONDS))
    if [ "$remaining" -le 0 ]; then
      echo "$name did not come up at $url" >&2
      if [ "${CI:-}" != true ]; then tail -n 20 "$(logfile "$name")" >&2 || true; fi
      exit 1
    fi
    if curl --max-time "$remaining" -fsS -o /dev/null "$url" 2>/dev/null; then
      echo "$name up: $url"
      return 0
    fi
    sleep 1
  done
}

services() {
  # spec: name, host port, container port, health probe. Host ports are env-overridable so a
  # local dry-run does not collide with the development containers on 5432/8025.
  local spec
  for spec in "postgres:${POSTGRES_PORT}:5432:pg_isready -U xnurse -d xnurse" \
              "mailpit:${MAILPIT_PORT}:8025:/mailpit readyz"; do
    local name rest port container_port probe
    name="xnu-zap-${spec%%:*}"; rest="${spec#*:}"; port="${rest%%:*}"
    rest="${rest#*:}"; container_port="${rest%%:*}"; probe="${rest#*:}"
    if docker inspect "$name" >/dev/null 2>&1; then
      [ "$(docker inspect -f '{{.State.Status}}' "$name")" = running ] && continue
      docker rm --force "$name" >/dev/null
    fi
    docker run --detach --name "$name" --publish "127.0.0.1:${port}:${container_port}" \
      --env POSTGRES_USER=xnurse --env POSTGRES_PASSWORD=xnurse-ci --env POSTGRES_DB=xnurse \
      --health-cmd "$probe" --health-interval 2s --health-timeout 3s --health-retries 30 \
      "$([ "${name##*-}" = mailpit ] && echo axllent/mailpit:v1.34.1 || echo postgres:16-alpine)" \
      > /dev/null
  done
  local name
  for name in xnu-zap-postgres xnu-zap-mailpit; do
    local deadline=$((SECONDS + 90))
    until [ "$(docker inspect -f '{{.State.Health.Status}}' "$name")" = healthy ]; do
      if [ "$SECONDS" -ge "$deadline" ]; then
        echo "Service did not become healthy: $name" >&2
        docker logs "$name" >&2
        exit 1
      fi
      sleep 1
    done
  done
}

migrate() {
  : "${MIGRATION_DATABASE_URL:?set MIGRATION_DATABASE_URL}"
  : "${DATABASE_URL:?set DATABASE_URL}"
  (cd "$ROOT" && . ./tools/toolchain/environment.sh && bun run db:migrate && bun run seed:guides)
}

build() {
  local target="${1:-all}"
  case "$target" in
    site | web | backoffice | all) ;;
    *) echo "unknown build target: $target" >&2; exit 2 ;;
  esac
  (
    cd "$ROOT"
    . ./tools/toolchain/environment.sh
    if [ "$target" = site ] || [ "$target" = all ]; then
      NODE_ENV=production API_ORIGIN="$API_ORIGIN" \
        NEXT_PUBLIC_API_URL="${NEXT_PUBLIC_API_URL:-$API_ORIGIN}" \
        NEXT_PUBLIC_APP_URL="${APP_ORIGIN:-http://127.0.0.1:${WEB_PORT}}" \
        NEXT_PUBLIC_SITE_URL="${SITE_ORIGIN:-http://127.0.0.1:${SITE_PORT}}" \
        bun run --filter @x-nurse/site build --webpack
    fi
    if [ "$target" = web ] || [ "$target" = all ]; then
      VITE_API_URL="${VITE_API_URL:-$API_ORIGIN}" bun run --filter @x-nurse/web build
    fi
    if [ "$target" = backoffice ] || [ "$target" = all ]; then
      bun run --filter @x-nurse/backoffice-web build
    fi
  )
}

background() {
  local name="$1"; shift
  if [ -f "$(pidfile "$name")" ] && kill -0 "$(cat "$(pidfile "$name")")" 2>/dev/null; then
    echo "$name already running"
    return 0
  fi
  nohup "$@" >>"$(logfile "$name")" 2>&1 &
  echo $! >"$(pidfile "$name")"
  echo "$name started (pid $(cat "$(pidfile "$name")"), log $(logfile "$name"))"
}

serve() {
  require_env
  # CI shells inherit the engineering preload via BASH_ENV. Production launches
  # use the application guard in a clean environment and preserve each server PID.
  local guard="$ROOT/tools/tooling/application-runtime.cjs"
  # The three front ends bind 0.0.0.0 because the ZAP container reaches the host through
  # host.docker.internal (docker desktop proxy locally, host-gateway in CI). The Vite apps
  # are served as plain static files — the same shape the host serves in production; a
  # preview server would also refuse the scanner's Host header with a 403.
  background api env -u NODE_OPTIONS -u XNU_TOOLING_RUNTIME BASH_ENV=/dev/null XNU_APPLICATION_RUNTIME=bun \
    bun --cwd "$ROOT/apps/api" --no-env-file --preload "$guard" \
    --preload "$ROOT/tools/tooling/optional-env.mjs" src/serve.ts
  wait_http api "$API_ORIGIN/v1/health" 60
  background web env -u NODE_OPTIONS -u XNU_TOOLING_RUNTIME BASH_ENV=/dev/null python3 -m http.server \
    "$WEB_PORT" --bind 0.0.0.0 --directory "$ROOT/apps/web/dist"
  wait_http web "http://127.0.0.1:${WEB_PORT}/" 60
  background backoffice env -u NODE_OPTIONS -u XNU_TOOLING_RUNTIME BASH_ENV=/dev/null python3 -m http.server \
    "$BACKOFFICE_PORT" --bind 0.0.0.0 --directory "$ROOT/apps/backoffice-web/dist"
  wait_http backoffice "http://127.0.0.1:${BACKOFFICE_PORT}/" 60
  background site env -u NODE_OPTIONS -u XNU_TOOLING_RUNTIME BASH_ENV=/dev/null XNU_APPLICATION_RUNTIME=bun \
    API_ORIGIN="$API_ORIGIN" NODE_ENV=production bun --cwd "$ROOT/apps/site" --no-env-file --preload "$guard" \
    --bun ./node_modules/next/dist/bin/next start --hostname 0.0.0.0 --port "$SITE_PORT"
  # A cold Next boot can take more than two minutes on a busy machine (same budget as e2e).
  wait_http site "http://127.0.0.1:${SITE_PORT}/calculadoras" 180
}

scan_one() {
  local name="$1" port="$2" extra target
  extra=""
  target="http://host.docker.internal:${port}"
  if [ "$(uname -s)" = Linux ]; then
    # CI machine executor (rootful docker): share the host network so the scanner
    # reaches the loopback servers directly; the host-gateway alias resolved but the
    # connection was refused in job 5e85ae16.
    extra="--network host"
    target="http://127.0.0.1:${port}"
  fi
  local work="$REPORTS/$name"
  mkdir -p "$work" || return 1
  rm -f "$work/zap-$name.html" "$work/zap-$name.json" || return 1
  # The container writes reports as its own zap user; a world-writable directory keeps
  # the uid mismatch from failing the report write (EACCES on /zap/wrk/zap.yaml).
  chmod 777 "$work" || return 1
  # Re-probe the target before paying for the scan: when a server is down, dump its log
  # here instead of a bare connection error inside the container.
  wait_http "$name" "http://127.0.0.1:${port}/" 30
  echo "== ZAP baseline: $name at $target (image ${ZAP_IMAGE}) =="
  # shellcheck disable=SC2086
  docker run --rm $extra -v "$work:/zap/wrk:rw" "$ZAP_IMAGE" \
    zap-baseline.py -t "$target" -m "$ZAP_MINUTES" -I \
    -r "zap-${name}.html" -J "zap-${name}.json" || return 1
  # A successful container exit alone cannot prove that the target was scanned.
  test -s "$work/zap-$name.html" || return 1
  python3 - "$work/zap-$name.json" "$work/zap-$name.html" "$target" <<'PY' || return 1
import json, sys
from pathlib import Path
from urllib.parse import urlsplit

target = urlsplit(sys.argv[3])
def matches(site):
    if "@name" in site:
        name = urlsplit(site["@name"])
        return (name.scheme, name.hostname, name.port) == (target.scheme, target.hostname, target.port)
    return (site.get("@host") == target.hostname
            and str(site.get("@port")) == str(target.port)
            and str(site.get("@ssl")).lower() == "false")

with open(sys.argv[1], encoding="utf-8") as report:
    sites = json.load(report).get("site")
if not isinstance(sites, list) or not all(
    isinstance(site, dict) and isinstance(site.get("alerts"), list) for site in sites
) or not any(matches(site) for site in sites):
    sys.exit("ZAP report missing scan results for the requested origin")
html = Path(sys.argv[2]).read_text(encoding="utf-8").lower()
if "<html" not in html or "</html>" not in html:
    sys.exit("Incomplete ZAP HTML report")
PY
  echo "== $name done: reports in zap-reports/$name/zap-${name}.{html,json} =="
}

port_of() {
  case "$1" in
    site) echo "$SITE_PORT" ;;
    web) echo "$WEB_PORT" ;;
    backoffice) echo "$BACKOFFICE_PORT" ;;
    *) return 1 ;;
  esac
}

scan() {
  local target="${1:?scan site|web|backoffice|all}" failed=0 name
  case "$target" in
    site | web | backoffice) scan_one "$target" "$(port_of "$target")" ;;
    all)
      # Run at most two scanners on the large executor. Every target is
      # reaped even on failure. Isolated mounts prevent zap.yaml collisions.
      scan_one site "$SITE_PORT" &
      local site_pid=$!
      for name in web backoffice; do
        scan_one "$name" "$(port_of "$name")" &
        wait "$!" || failed=1
      done
      wait "$site_pid" || failed=1
      exit "$failed"
      ;;
    *) echo "unknown scan target: $target" >&2; exit 2 ;;
  esac
}

stop() {
  local name
  for name in api web backoffice site; do
    if [ -f "$(pidfile "$name")" ]; then
      kill "$(cat "$(pidfile "$name")")" 2>/dev/null || true
      rm -f "$(pidfile "$name")"
    fi
  done
  docker rm --force xnu-zap-postgres xnu-zap-mailpit > /dev/null 2>&1 || true
}

case "${1:?subcommand services|migrate|pull|build|serve|verify|scan|stop}" in
  services) services ;;
  migrate) migrate ;;
  pull) docker pull "$ZAP_IMAGE" ;;
  build) shift; build "${1:-all}" ;;
  serve) serve ;;
  # Bun terminates child processes when their launching shell exits.
  verify) serve; scan all ;;
  scan) shift; scan "$@" ;;
  stop) stop ;;
  *) echo "unknown subcommand: $1" >&2; exit 2 ;;
esac
