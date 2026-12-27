#!/usr/bin/env bash
# 035/FR-005, FR-006, NFR-002 (T-018): puts a verified package on the server, or returns to the version
# before it. setup.sh installs it as `xnurse-release`. The administrator runs it with sudo:
#
#   xnurse-release COMMIT [--stop]   releases the package that release-package.yml built from COMMIT
#   xnurse-release return [--stop]   goes back to the version that was in use before the present one
#
# A version that needs another Bun cannot be reloaded without a stop of some seconds. The command
# refuses it without --stop, so that the administrator chooses the hour.
#
# Exit codes: 1, nothing in use changed. 3, the new version failed and the former one is back. 4, the
# former one did not come back: look at `journalctl -u xnurse-api -u xnurse-site`.
#
# A return does not undo a migration, because migrations are additive (decision 0041).

set -euo pipefail
umask 022
export LC_ALL=C

root=/opt/xnurse
lib="$(cd "$(dirname "$(readlink -f "$0")")" && pwd -P)"
releases="$root/releases"
current="$root/current"
former="$root/former"
downloads=/var/lib/xnurse/downloads
work="$releases/.new"
name_guard=/etc/xnurse/name-guard
repository=web2solutions/x-nurse
free_bytes=$((5 * 1024 * 1024 * 1024))
kept=3
allow_stop=""
previous=""
former_before=""
switching=""

# The terminal of the administrator can close in the middle, so the journal has every step too.
say() { echo "xnurse-release: $1" 2>/dev/null || true; logger -t xnurse-release -- "$1" || true; }
fail() { say "$1" >&2; exit "${2:-1}"; }

# Its own session: Ctrl-C reaches this script, and never PM2 in the middle of a change.
instances() { setsid --wait "$lib/instances.sh" "$@" 9>&-; }

# The link never lacks a target, because it is replaced and not written again.
point() { ln -sfn "$1" "$2.new" && mv -T "$2.new" "$2"; }

bun_of() { echo "$root/bun/$(tr -d '\r\n' < "$1/.bun-version")"; }
same_bun() { [ "$(readlink "$root/bun/current")" = "$(bun_of "$1")" ]; }
running() { systemctl --quiet is-active xnurse-api && systemctl --quiet is-active xnurse-site; }

# The services take seconds to start. A check that passes proves that every instance stays up.
check_soon() {
  local tries=0
  until instances check > /dev/null 2>&1; do
    tries=$((tries + 1))
    [ "$tries" -lt 12 ] || { instances check || true; return 1; }
    sleep 2
  done
}

# use RELEASE: puts it in use, and succeeds only when every instance runs it and answers. Callers test
# its result, which turns `set -e` off in here: each step names its own failure.
use() {
  if running && same_bun "$1"; then
    point "$1" "$current" && instances reload && instances check
  else
    systemctl stop xnurse-api xnurse-site || return 1
    point "$(bun_of "$1")" "$root/bun/current" && point "$1" "$current" || return 1
    systemctl reset-failed xnurse-api xnurse-site 2>/dev/null || true
    systemctl start xnurse-api xnurse-site && check_soon
  fi
}

go_back() {
  local start=$SECONDS
  switching=""
  if [ -n "$former_before" ]; then point "$former_before" "$former"; else rm -f "$former"; fi
  if [ -z "$previous" ]; then
    systemctl stop xnurse-api xnurse-site
    rm -f "$current"
    say "the first release failed, and nothing is in use"
    return 3
  fi
  # A reload that was cut leaves PM2 busy for some seconds, so the return insists.
  if use "$previous" || use "$previous"; then
    say "the former version is back in $((SECONDS - start)) s: $(basename "$previous")"
    return 3
  fi
  say "THE FORMER VERSION DID NOT COME BACK: journalctl -u xnurse-api -u xnurse-site"
  return 4
}

finish() {
  local code=$?
  trap - EXIT
  trap '' HUP INT TERM
  set +e
  systemctl stop xnurse-release-migrate xnurse-release-backup 2>/dev/null
  if [ -n "$switching" ]; then go_back; code=$?; fi
  rm -rf "$work"
  exit "$code"
}

# switch_to RELEASE: the only place that changes what is in use.
switch_to() {
  previous="$(readlink -e "$current" || true)"
  former_before="$(readlink -e "$former" || true)"
  switching=yes
  if [ -n "$previous" ]; then point "$previous" "$former"; fi
  use "$1" || fail "the new version does not work"
  switching=""
  touch "$1"
}

require_hour() {
  if [ -z "$(readlink -e "$current" || true)" ] || same_bun "$1" || [ -n "$allow_stop" ]; then return; fi
  fail "it needs another Bun, so the product stops for some seconds: run it again with --stop"
}

# A file that is already there is used, because every one is verified below.
download() {
  local name
  for name in "$package" "$package.sha256" "$package.sigstore.json"; do
    [ ! -s "$downloads/$name" ] || continue
    curl --fail --silent --show-error --location --retry 3 --proto '=https' --max-time 900 \
      "https://github.com/$repository/releases/download/package-$commit/$name" -o "$downloads/$name.part" \
      || fail "$name was not downloaded: did release-package.yml run for this commit?"
    mv "$downloads/$name.part" "$downloads/$name"
  done
}

forget_downloads() { rm -f "$downloads/$package" "$downloads/$package".*; }

# The attestation says that release-package.yml of main made these bytes, on a machine of GitHub. That
# workflow refuses a commit without its gates (AC-005.1). No token is needed, and none is here.
verify() {
  local home="$work/gh"
  mkdir -p "$home"
  (cd "$downloads" && sha256sum --check --strict --status "$package.sha256") \
    || { forget_downloads; fail "the checksum does not match"; }
  env -i PATH=/usr/bin:/bin "HOME=$home" GH_NO_UPDATE_NOTIFIER=1 GH_TELEMETRY=false \
    "$root/gh/current/gh" attestation verify "$downloads/$package" --bundle "$downloads/$package.sigstore.json" \
    --repo "$repository" --signer-workflow "$repository/.github/workflows/release-package.yml" \
    --source-ref refs/heads/main --deny-self-hosted-runners > "$work/verify" 2>&1 \
    || { tail -n 3 "$work/verify" >&2; forget_downloads; fail "the attestation does not match: the package was refused"; }
  rm -rf "$home" "$work/verify"
}

unpack() {
  tar --zstd --no-same-owner -C "$work" -xf "$downloads/$package" || fail "the package does not open"
  [ "$(ls -A "$work")" = "$commit" ] || fail "the package holds another directory"
  # The attestation covers the content, and the content names its commit.
  grep -qx "$commit" "$work/$commit/RELEASE" || fail "the package is of another commit"
  local page
  for page in apps/web apps/backoffice-web; do
    [ -s "$work/$commit/$page/dist/index.html" ] || fail "the package has no $page"
  done
  rm -rf "$release"
  mv "$work/$commit" "$release"
}

# job NAME PROPERTY... -- COMMAND: systemd reads the secrets, as it does for the services, and keeps
# the output in the journal.
job() {
  local name="xnurse-release-$1" properties=()
  shift
  while [ "$1" != -- ]; do properties+=(-p "$1"); shift; done
  shift
  systemctl reset-failed "$name" 2>/dev/null || true
  systemd-run --quiet --wait --collect "--unit=$name" -p Type=exec -p NoNewPrivileges=yes \
    -p ProtectSystem=strict -p ProtectHome=yes -p PrivateTmp=yes -p RuntimeMaxSec=1800 "${properties[@]}" "$@" \
    || fail "$name failed, and nothing in use changed: journalctl -u $name"
}

back_up() {
  if [ -z "$(readlink -e "$current" || true)" ]; then
    say "no version was in use, so there is no data to copy"
    return
  fi
  job backup User=xnurse-backup EnvironmentFile=/etc/xnurse/backup.env \
    ReadWritePaths=/var/lib/xnurse/backups -- "$lib/backup.sh" backup
}

# The rights of the owner of the tables stay in this job, under a user that exists only while it runs.
# The list of blocked names is readable by the group of the API, which needs it too.
migrate() {
  job migrate DynamicUser=yes SupplementaryGroups=xnurse-api EnvironmentFile=/etc/xnurse/migrate.env \
    "WorkingDirectory=$release" -- /usr/bin/env "PATH=$(bun_of "$release"):/usr/bin:/bin" HOME=/tmp \
    "NAME_GUARD_FILE=$name_guard" /bin/bash -c 'bun run db:migrate && bun run seed'
}

# The one in use, the former one, and the newest of the others.
prune() {
  local name count=0
  while read -r name; do
    case "$releases/$name" in "$(readlink -e "$current")" | "$(readlink -e "$former" || true)") continue ;; esac
    count=$((count + 1))
    [ "$count" -le $((kept - 2)) ] || rm -rf "${releases:?}/$name"
  done < <(find "$releases" -mindepth 1 -maxdepth 1 -type d -regextype posix-extended -regex '.*/[a-f0-9]{40}' \
    -printf '%T@ %f\n' | sort -rn | cut -d ' ' -f 2)
}

cmd_release() {
  local commit="$1" package="xnurse-$1.tar.zst" release="$releases/$1"
  if [ "$(readlink -e "$current" || true)" = "$release" ]; then say "$commit is already in use"; return; fi
  [ "$(df --output=avail -B1 "$root" | tail -n 1)" -ge "$free_bytes" ] || fail "less than 5 GB are free"
  # Without it the seed writes nothing (constitution IX).
  [ -s "$name_guard" ] || fail "$name_guard is missing"
  rm -rf "$work"
  mkdir -m 700 "$work"
  download
  verify
  say "the package of $commit is the one that main built"
  unpack
  require_hour "$release"
  "$release/infra/server/setup.sh" bun 9>&- || fail "its Bun was not installed"
  back_up
  migrate
  say "the database is ready"
  # PM2 starts a trial with the Bun it runs with, so another Bun is proven only by the start.
  if running && same_bun "$release"; then instances try "$release" || fail "the trial failed, and nothing in use changed"; fi
  switch_to "$release"
  forget_downloads
  prune
  say "$commit is in use"
}

cmd_return() {
  local target
  target="$(readlink -e "$former")" || fail "there is no former version"
  require_hour "$target"
  switch_to "$target"
  say "$(basename "$target") is in use again"
}

usage() { echo "usage: xnurse-release COMMIT [--stop] | return [--stop]" >&2; exit 2; }

[ $# -ge 1 ] && [ $# -le 2 ] || usage
case "${2:-}" in '') ;; --stop) allow_stop=yes ;; *) usage ;; esac
[[ "$1" =~ ^([a-f0-9]{40}|return)$ ]] || usage
[ "$(id -u)" -eq 0 ] || fail "run it with sudo" 2
exec 9>/run/xnurse-release.lock
flock -n 9 || fail "another release is running" 75
trap '' PIPE
trap 'exit 1' HUP INT TERM
trap finish EXIT
if [ "$1" = return ]; then cmd_return; else cmd_release "$1"; fi
