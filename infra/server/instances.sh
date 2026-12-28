#!/usr/bin/env bash
# 035/FR-006, FR-016 (T-037): the instances of the API and of the site during a release. The release
# (T-018) uses these steps in this order, and the administrator can run them alone, as root:
#
#   instances.sh try RELEASE   starts one instance of RELEASE beside the ones in use, on another
#                              port, waits for its health and for its public pages (039/FR-002), and
#                              ends it. Nothing in use changes
#   instances.sh reload [SERVICE]  replaces the instances by the version that /opt/xnurse/current names.
#                              No request is lost
#   instances.sh check         fails unless every instance runs that version, stays up, and answers
#
# The word of PM2 is not enough: it reports success for a version that ends when it starts.

set -euo pipefail
umask 022
export LC_ALL=C

root=/opt/xnurse
current="$root/current"
bun="$root/bun/current/bun"
pm2="$root/pm2/current/node_modules/pm2/bin/pm2"
nginx=http://127.0.0.1:8081
steady_seconds=4

fail() { echo "instances.sh: $1" >&2; exit "${2:-1}"; }

# run_pm2 SERVICE [NAME=VALUE...] -- ARGUMENTS: only the named variables reach PM2, which gives its
# own environment to the instances.
run_pm2() {
  local service="$1" values=()
  shift
  while [ "$1" != -- ]; do values+=("$1"); shift; done
  shift
  (cd / && runuser -u "xnurse-$service" -- env -i PATH=/usr/bin:/bin "HOME=/var/lib/xnurse-$service" \
    "PM2_HOME=/var/lib/xnurse-$service/pm2" PM2_DISCRETE_MODE=true NO_COLOR=1 \
    ${values[@]+"${values[@]}"} timeout 120 "$bun" "$pm2" "$@")
}

# A command of PM2 that finds no PM2 starts one of its own, outside systemd, and the two then block
# each other. So nothing here calls PM2 before the one of the service listens.
require_services() {
  local service
  for service in api site; do
    ss -Hxl | grep -qF "/var/lib/xnurse-$service/pm2/rpc.sock" \
      || fail "xnurse-$service is not running: systemctl status xnurse-$service"
  done
}

# setting RELEASE SERVICE FIELD
setting() {
  "$bun" -p "const all = require('$1/infra/server/pm2/instances.cjs'); all.services['$2']['$3']"
}

# One line for each instance: process id, state, and number of restarts.
processes() {
  run_pm2 "$1" -- jlist | grep '^\[' | tail -n 1 \
    | jq -r --arg name "$2" '.[] | select(.name == $name) | "\(.pid) \(.pm2_env.status) \(.pm2_env.restart_time)"'
}

answers() { curl --silent --fail --output /dev/null --max-time 5 "$1"; }

path_of() { if [ "$1" = api ]; then echo /v1/health; else echo /robots.txt; fi; }

# runs SERVICE NAME COUNT RELEASE: every instance is up and has the files of that release open.
runs() {
  local service="$1" name="$2" count="$3" release="$4" list pid state
  list="$(processes "$service" "$name")"
  [ "$(grep -c . <<< "$list")" -eq "$count" ] || { echo "$name does not have $count instances"; return 1; }
  while read -r pid state _; do
    [ "$state" = online ] || { echo "an instance of $name is $state"; return 1; }
    [ "$(readlink "/proc/$pid/cwd")" = "$release" ] || { echo "an instance of $name runs another version"; return 1; }
  done <<< "$list"
}

# The site on trial makes every public page, with the API on trial. A page that fails stops the release.
wait_pages() {
  local state="$1/pages/.state.json" end=$((SECONDS + 900)) failed
  [ -d "$1/pages" ] || return 0
  until jq -e .complete "$state" >/dev/null 2>&1; do
    [ "$SECONDS" -lt "$end" ] || fail "the pages were not ready in 15 minutes"
    runs site site-try 1 "$1" >/dev/null || fail "the new site ended while it made the pages: journalctl -u xnurse-site"
    sleep 3
  done
  failed="$(jq -r '.failures[:3][] | "\(.path) (\(.reason))"' "$state" | paste -sd ' ')"
  [ -z "$failed" ] || fail "pages were not made: $failed"
  echo "try: $(jq -r '"\(.last.pages) pages in \(.last.seconds) s"' "$state")"
}

cmd_try() {
  local release service port path tries
  release="$(readlink -f "${1:-}")" || fail "usage: instances.sh try RELEASE" 2
  [ -f "$release/infra/server/pm2/instances.cjs" ] || fail "$release is not a release" 2
  # PM2 starts the instances with the Bun it runs with, so a new one needs a stop of the services.
  [ "$(cat "$release/.bun-version")" = "$("$bun" --version)" ] || fail "the release needs another Bun: see plan 2.12" 3
  trap 'for service in api site; do run_pm2 "$service" -- delete "$service-try" >/dev/null 2>&1 || true; done' EXIT
  for service in api site; do
    port=$(($(setting "$release" "$service" port) + $("$bun" -p "require('$release/infra/server/pm2/instances.cjs').spareOffset")))
    path="$(path_of "$service")"
    # The port must be free, or another program could answer in place of the new version.
    if ss -Hltn "sport = :$port" | grep -q .; then fail "port $port is in use"; fi
    run_pm2 "$service" "XNURSE_TRY=$release" -- start "$release/infra/server/pm2/$service.config.cjs" >/dev/null \
      || fail "the new $service did not start"
    tries=0
    until answers "http://127.0.0.1:$port$path"; do
      tries=$((tries + 1))
      if [ "$tries" -ge 60 ] || ! runs "$service" "$service-try" 1 "$release" >/dev/null; then
        fail "the new $service does not answer: journalctl -u xnurse-$service"
      fi
      sleep 0.5
    done
    runs "$service" "$service-try" 1 "$release" || fail "the new $service did not stay up"
  done
  wait_pages "$release"
  echo "try: the new version answers"
}

cmd_reload() {
  local service services=(api site)
  case "${1:-}" in '') ;; api | site) services=("$1") ;; *) fail "usage: instances.sh reload [api | site]" 2 ;; esac
  for service in "${services[@]}"; do
    run_pm2 "$service" -- reload "$current/infra/server/pm2/$service.config.cjs" >/dev/null \
      || fail "$service did not reload"
  done
  echo "reload: done. Run instances.sh check"
}

# The API confirms a publication only to the sites it knows (AC-016.3).
check_site_list() {
  local listed expected port count
  port="$(setting "$current" site port)"
  count="$(setting "$current" site instances)"
  expected="$(for ((i = 0; i < count; i++)); do echo "http://127.0.0.1:$((port + i))"; done | sort)"
  listed="$(sed -nE 's/^SITE_INTERNAL_URL=["'\'']?([^"'\'']*)["'\'']?$/\1/p' /etc/xnurse/api.env \
    | tail -n 1 | tr ',' '\n' | tr -d ' ' | sort)"
  [ "$listed" = "$expected" ] || fail "SITE_INTERNAL_URL must list every instance of the site: $(tr '\n' ' ' <<< "$expected")"
}

cmd_check() {
  local release service count port before after i
  release="$(readlink -e "$current")" || fail "no release is in use"
  check_site_list
  # PM2 ends a reload some moments before it calls the new instances online.
  for ((i = 0; i < 20; i++)); do
    before="$(processes api api; processes site site)"
    grep -qE ' (launching|stopping|waiting restart) ' <<< "$before" || break
    sleep 0.5
  done
  sleep "$steady_seconds"
  after="$(processes api api; processes site site)"
  [ "$before" = "$after" ] || fail "an instance started again during the check"
  for service in api site; do
    count="$(setting "$release" "$service" instances)"
    runs "$service" "$service" "$count" "$release" || fail "$service is not ready"
    port="$(setting "$release" "$service" port)"
    if [ "$service" = site ]; then
      for ((i = 0; i < count; i++)); do
        answers "http://127.0.0.1:$((port + i))$(path_of site)" || fail "instance $i of the site does not answer"
      done
    fi
    # The system chooses the instance of each connection, so one good answer proves only one.
    for ((i = 0; i < count * 10; i++)); do
      answers "$nginx$(path_of "$service")" || fail "$service does not answer through nginx"
    done
  done
  echo "check: every instance runs $(basename "$release") and answers"
}

[ "$(id -u)" -eq 0 ] || fail "run it as root" 2
case "${1:-}" in try | reload | check) require_services ;; esac
case "${1:-}" in
  try) shift; cmd_try "$@" ;;
  reload) shift; cmd_reload "$@" ;;
  check) cmd_check ;;
  *) fail "usage: instances.sh try RELEASE | reload | check" 2 ;;
esac
