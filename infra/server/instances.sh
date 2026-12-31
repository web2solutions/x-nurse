#!/usr/bin/env bash
# 035/FR-006, FR-016 (T-037): the instances of the API and of the site during a release. The release
# (T-018) uses these steps in this order, and the administrator can run them alone, as root:
#
#   instances.sh try RELEASE [--pages-ready]
#                              starts one instance of the API of RELEASE beside the ones in use, on
#                              another port, and waits for its health. Then its site makes every public
#                              page (039/FR-002), unless the release kept the ones in use. Both end.
#                              Nothing in use changes, and a stopped site stays stopped
#   instances.sh pages         makes the public pages of the version in use while the site is stopped
#   instances.sh reload [SERVICE...]  replaces the instances by the version that /opt/xnurse/current
#                              names. No request of the API is lost
#   instances.sh check [SERVICE...]  fails unless every instance runs that version, stays up, and answers
#
# The API runs under PM2. The site has no program that stays up (035/FR-016): xnurse-site.socket starts
# the one that makes the pages, and it ends when nothing asks for it.
#
# Without a name, reload and check work on the API and on the site.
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
# The address of the socket of the site, and the port of the version on trial.
site_url=http://127.0.0.1:3100
site_trial_port=4100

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
listens() { ss -Hxl | grep -qF "/var/lib/xnurse-$1/pm2/rpc.sock"; }
require_services() {
  local service
  for service in "$@"; do
    case "$service" in
      api) listens api || fail "xnurse-api is not running: systemctl status xnurse-api" ;;
      site) systemctl --quiet is-active xnurse-site.socket || fail "the site is stopped: systemctl status xnurse-site.socket" ;;
      *) fail "there is no service $service: use api or site" 2 ;;
    esac
  done
}

# The program that makes the pages, of another release, with the limits of xnurse-site.service and on a port
# of its own. It makes every page, and no change reaches it, so the one in use looks for them after.
site_trial=xnurse-site-trial
start_site_trial() { # start_site_trial RELEASE API_PORT
  local limits
  mapfile -t limits < <(sed -nE '/^\[Service\]/,/^\[/{/^(User|Group|StateDirectory(Mode)?|MemoryMax|NoNewPrivileges|Protect[A-Za-z]+|Private[A-Za-z]+|RestrictSUIDSGID|CapabilityBoundingSet|UMask)=/s/^/--property=/p}' \
    /etc/systemd/system/xnurse-site.service)
  [ "${#limits[@]}" -gt 5 ] || fail "xnurse-site.service has no limits"
  if ss -Hltn "sport = :$site_trial_port" | grep -q .; then fail "port $site_trial_port is in use"; fi
  systemctl reset-failed "$site_trial" 2>/dev/null || true
  # What the unit sets counts before /etc/xnurse/site.env.
  systemd-run --quiet --collect "--unit=$site_trial" "${limits[@]}" "--property=WorkingDirectory=$1" \
    --setenv=HOME=/var/lib/xnurse-site --setenv=NO_COLOR=1 "--setenv=PORT=$site_trial_port" \
    --setenv=SITE_PAGES_TRIAL=on "--setenv=API_ORIGIN=http://127.0.0.1:$2" \
    "$bun" "$1/infra/server/pm2/site.cjs" || fail "the new site did not start"
}

end_trial() {
  systemctl stop "$site_trial" 2>/dev/null || true
  if listens api; then run_pm2 api -- delete api-try >/dev/null 2>&1 || true; fi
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

answers() { curl --silent --fail --output /dev/null --max-time "${2:-5}" "$1"; }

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
    systemctl --quiet is-active "$site_trial" || fail "the new site ended while it made the pages: journalctl -u $site_trial"
    sleep 3
  done
  failed="$(jq -r '.failures[:3][] | "\(.path) (\(.reason))"' "$state" | paste -sd ' ')"
  [ -z "$failed" ] || fail "pages were not made: $failed"
  echo "try: $(jq -r '"\(.last.pages) pages in \(.last.seconds) s"' "$state")"
}

cmd_try() {
  local release port tries=0 spare pages="${2:-}"
  release="$(readlink -f "${1:-}")" || fail "usage: instances.sh try RELEASE [--pages-ready]" 2
  [ -f "$release/infra/server/pm2/instances.cjs" ] || fail "$release is not a release" 2
  case "$pages" in '' | --pages-ready) ;; *) fail "usage: instances.sh try RELEASE [--pages-ready]" 2 ;; esac
  # PM2 starts the instances with the Bun it runs with, so a new one needs a stop of the services.
  [ "$(cat "$release/.bun-version")" = "$("$bun" --version)" ] || fail "the release needs another Bun: see plan 2.12" 3
  trap end_trial EXIT
  spare="$("$bun" -p "require('$release/infra/server/pm2/instances.cjs').spareOffset")"
  port=$(($(setting "$release" api port) + spare))
  # The port must be free, or another program could answer in place of the new version.
  if ss -Hltn "sport = :$port" | grep -q .; then fail "port $port is in use"; fi
  run_pm2 api "XNURSE_TRY=$release" -- start "$release/infra/server/pm2/api.config.cjs" >/dev/null \
    || fail "the new api did not start"
  until answers "http://127.0.0.1:$port/v1/health"; do
    tries=$((tries + 1))
    if [ "$tries" -ge 60 ] || ! runs api api-try 1 "$release" >/dev/null; then
      fail "the new api does not answer: journalctl -u xnurse-api"
    fi
    sleep 0.5
  done
  runs api api-try 1 "$release" || fail "the new api did not stay up"
  if [ -z "$pages" ]; then
    start_site_trial "$release" "$port"
    wait_pages "$release"
  fi
  echo "try: the new version answers"
}

# The pages of the version in use, made while the site stays stopped, from the API in use.
cmd_pages() {
  local release
  release="$(readlink -e "$current")" || fail "no release is in use"
  if systemctl --quiet is-active xnurse-site.socket; then fail "the site runs, so it makes its own pages"; fi
  trap end_trial EXIT
  start_site_trial "$release" "$(setting "$release" api port)"
  wait_pages "$release"
}

# A restart starts the program of the version in use at once: it makes what that version lacks, and ends.
cmd_reload() {
  local service
  for service in "$@"; do
    if [ "$service" = site ]; then
      systemctl restart xnurse-site || fail "site did not reload"
    else
      run_pm2 api -- reload "$current/infra/server/pm2/api.config.cjs" >/dev/null || fail "api did not reload"
    fi
  done
  echo "reload: done. Run instances.sh check"
}

# The API confirms a publication only to the sites it knows (AC-016.3).
check_site_list() {
  local listed
  listed="$(sed -nE 's/^SITE_INTERNAL_URL=["'\'']?([^"'\'']*)["'\'']?$/\1/p' /etc/xnurse/api.env \
    | tail -n 1 | tr -d ' ')"
  [ "$listed" = "$site_url" ] || fail "SITE_INTERNAL_URL must be the socket of the site: $site_url"
}

# One line for each instance. A site that ended for lack of work has none until it is asked.
processes_of() {
  local each
  for each in "$@"; do
    if [ "$each" = site ]; then systemctl show -p NRestarts --value xnurse-site; else processes api api; fi
  done
}

# The program that the socket starts answers, and has the files of this version open.
check_site() { # check_site RELEASE
  local pid
  systemctl start xnurse-site || fail "the site does not start: journalctl -u xnurse-site"
  answers "$site_url/robots.txt" 30 || fail "the site does not answer: journalctl -u xnurse-site"
  pid="$(systemctl show -p MainPID --value xnurse-site)"
  [ "$(readlink "/proc/$pid/cwd")" = "$1" ] || fail "the site runs another version"
}

cmd_check() {
  local release service count before after i
  release="$(readlink -e "$current")" || fail "no release is in use"
  check_site_list
  for service in "$@"; do [ "$service" != site ] || check_site "$release"; done
  # PM2 ends a reload some moments before it calls the new instances online.
  for ((i = 0; i < 20; i++)); do
    before="$(processes_of "$@")"
    grep -qE ' (launching|stopping|waiting restart) ' <<< "$before" || break
    sleep 0.5
  done
  sleep "$steady_seconds"
  after="$(processes_of "$@")"
  [ "$before" = "$after" ] || fail "an instance started again during the check"
  for service in "$@"; do
    [ "$service" = api ] || continue
    count="$(setting "$release" api instances)"
    runs api api "$count" "$release" || fail "api is not ready"
    # The system chooses the instance of each connection, so one good answer proves only one.
    for ((i = 0; i < count * 10; i++)); do
      answers "$nginx/v1/health" || fail "api does not answer through nginx"
    done
  done
  echo "check: every instance runs $(basename "$release") and answers"
}

[ "$(id -u)" -eq 0 ] || fail "run it as root" 2
command="${1:-}"
[ $# -eq 0 ] || shift
case "$command" in
  try) require_services api; cmd_try "$@" ;;
  pages) require_services api; cmd_pages ;;
  reload | check)
    [ $# -gt 0 ] || set -- api site
    require_services "$@"
    "cmd_$command" "$@" ;;
  *) fail "usage: instances.sh try RELEASE [--pages-ready] | pages | reload [api] [site] | check [api] [site]" 2 ;;
esac
