#!/usr/bin/env bash
# 035/FR-005, FR-006, NFR-002 (T-018): puts a verified package on the server, or returns to the version
# before it. setup.sh installs it as `xnurse-release`. The administrator runs it with sudo:
#
#   xnurse-release COMMIT [--stop]   releases the package that release-package.yml built from COMMIT
#   xnurse-release return [--stop]   goes back to the version that was in use before the present one
#   xnurse-release seed              loads the seeds of the version in use again. A release loads them by
#                                    itself when they changed (019/FR-013)
#
# A version that needs another Bun cannot be reloaded without a stop of some seconds. The command
# refuses it without --stop, so that the administrator chooses the hour.
#
# xnurse-update.timer runs it for each new promotion of main (update.sh).
#
# Exit codes: 1, nothing in use changed. 75, another release is running. 76, it needs --stop. 3, the new version failed and the former one is back. 4, the
# former one did not come back: look at `journalctl -u xnurse-api -u xnurse-site`.
#
# A return does not undo a migration, because migrations are additive (decision 0041). A failed migration
# can leave part of it in the database, and the message then names the copy that was made before it.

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
pages=/var/lib/xnurse-site/pages
name_guard=/etc/xnurse/name-guard
repository=web2solutions/x-nurse
# shellcheck source=infra/server/release-source.sh
. "$lib/release-source.sh"
free_bytes=$((5 * 1024 * 1024 * 1024))
kept=3
allow_stop=""
previous=""
former_before=""
switching=""
# What this release puts in use. Without `site`, the site stays stopped.
parts=(api site)
migrating=""
copy=""
started="$(date +%s)"
said=""
target_commit=""
# A new version waits for the open requests of the former one. A return does not: it has 30 s in all
# (NFR-002), and a request can last 35 s.
release_grace=60
return_grace=8

# The terminal of the administrator can close in the middle, so the journal has every step too.
say() { said="$1"; echo "xnurse-release: $1" 2>/dev/null || true; logger -t xnurse-release -- "$1" || true; }
fail() { say "$1" >&2; exit "${2:-1}"; }

# Its own session: Ctrl-C reaches this script, and never PM2 in the middle of a change.
instances() { setsid --wait "$lib/instances.sh" "$@" 9>&-; }

# The link never lacks a target, because it is replaced and not written again.
point() { ln -sfn "$1" "$2.new" && mv -T "$2.new" "$2"; }

bun_of() { echo "$root/bun/$(tr -d '\r\n' < "$1/.bun-version")"; }
same_bun() { [ "$(readlink "$root/bun/current")" = "$(bun_of "$1")" ]; }
# The site has no program that stays up: it runs while its socket waits.
unit_of() { if [ "$1" = site ]; then echo xnurse-site.socket; else echo "xnurse-$1"; fi; }
running() {
  local part
  for part in "${parts[@]}"; do systemctl --quiet is-active "$(unit_of "$part")" || return 1; done
}

# The owner can stop the site, and a release keeps that choice (AC-016.5). systemd calls it `inactive`. A
# socket that failed is `failed`, and one that did not start yet since the boot has no time of its end.
keep_stopped() {
  parts=(api site)
  [ -n "$(readlink -e "$current" || true)" ] || return 0
  [ "$(systemctl show -p ActiveState --value xnurse-site.socket)" = inactive ] || return 0
  [ "$(systemctl show -p InactiveEnterTimestampMonotonic --value xnurse-site.socket)" != 0 ] || return 0
  parts=(api)
  say "a command stopped the site, so it stays stopped"
}

# The services take seconds to start. A check that passes proves that every instance stays up.
check_soon() { # check_soon SERVICE...
  local end=$((SECONDS + 40))
  until instances check "$@" > /dev/null 2>&1; do
    [ "$SECONDS" -lt "$end" ] || { instances check "$@" || true; return 1; }
    sleep 1
  done
}

units=(xnurse-api xnurse-site.socket xnurse-site)
stopped() { ! systemctl --quiet is-active "${units[@]}" && ! systemctl show -p ActiveState "${units[@]}" | grep -q deactivating; }

stop_services() { # stop_services SECONDS
  local end=$((SECONDS + $1))
  systemctl stop --no-block "${units[@]}" || return 1
  until stopped; do
    if [ "$SECONDS" -ge "$end" ]; then
      systemctl kill --signal=KILL xnurse-api xnurse-site 2>/dev/null || true
      break
    fi
    sleep 0.5
  done
  systemctl stop "${units[@]}"
}

# use RELEASE SECONDS: puts it in use, and succeeds only when every instance runs it and answers. When the
# services must stop, open requests have that time. Callers test its result, which turns `set -e` off in
# here: each step names its own failure.
use() {
  if running && same_bun "$1"; then
    point "$1" "$current" && instances reload "${parts[@]}" && instances check "${parts[@]}"
  else
    stop_services "$2" || return 1
    point "$(bun_of "$1")" "$root/bun/current" && point "$1" "$current" || return 1
    systemctl reset-failed "${units[@]}" 2>/dev/null || true
    # The site asks the API for its pages as soon as it starts.
    systemctl start xnurse-api && check_soon api || return 1
    [ "${#parts[@]}" -eq 1 ] || { systemctl start xnurse-site.socket xnurse-site && check_soon "${parts[@]}"; }
  fi
}

go_back() {
  local start=$SECONDS
  switching=""
  stage back
  if [ -n "$former_before" ]; then point "$former_before" "$former"; else rm -f "$former"; fi
  if [ -z "$previous" ]; then
    systemctl stop "${units[@]}"
    rm -f "$current"
    say "the first release failed, and nothing is in use"
    return 3
  fi
  # A reload that was cut leaves PM2 busy for some seconds. The second try goes past the 30 s, and it is
  # better than a product that stays down.
  prepare_pages "$previous" || true
  if use "$previous" "$return_grace" || use "$previous" "$return_grace"; then
    say "the former version is back in $((SECONDS - start)) s: $(basename "$previous")"
    return 3
  fi
  say "THE FORMER VERSION DID NOT COME BACK: journalctl -u xnurse-api -u xnurse-site"
  return 4
}

# The panel shows both: what runs now, and what each release did.
running_file=/run/xnurse-release.json
announce() { # announce COMMIT
  target_commit="$1"
  stage "${2:-package}"
}
# stage NAME: a part of the way that takes time begins, and the one before it ended (040/FR-031).
stages=""
stage() {
  stages="${stages:+$stages,}{\"key\":\"$1\",\"at\":$(date +%s%3N)}"
  printf '{"commit":"%s","at":%s000,"pid":%s,"stages":[%s]}\n' "$target_commit" "$started" "$$" "$stages" > "$running_file.new"
  mv "$running_file.new" "$running_file"
}
record() { # record CODE
  local history=/var/lib/xnurse/releases.jsonl
  rm -f "$running_file"
  # One that waits for its hour did nothing.
  [ -n "$target_commit" ] && [ "$1" -ne 76 ] || return 0
  { tail -n 99 "$history" 2>/dev/null
    jq -cn --arg commit "$target_commit" --arg kind "$kind" --arg text "$said" --argjson code "$1" --argjson stages "[$stages]" \
      --argjson at "$(date +%s)000" --argjson seconds "$(($(date +%s) - started))" \
      '{at: $at, kind: $kind, commit: $commit, code: $code, seconds: $seconds, text: $text, stages: $stages}'
  } > "$history.new" && mv "$history.new" "$history"
}

finish() {
  local code=$?
  trap - EXIT
  trap '' HUP INT TERM
  set +e
  systemctl stop xnurse-release-migrate xnurse-release-seed xnurse-release-backup 2>/dev/null
  if [ -n "$migrating" ]; then
    say "THE DATABASE MAY HAVE CHANGED, and the version in use did not. ${copy:+The copy made before is $copy}"
  fi
  if [ -n "$switching" ]; then go_back; code=$?; fi
  rm -rf "$work"
  record "$code"
  exit "$code"
}

# switch_to RELEASE SECONDS: the only place that changes what is in use.
switch_to() {
  previous="$(readlink -e "$current" || true)"
  former_before="$(readlink -e "$former" || true)"
  switching=yes
  stage swap
  if [ -n "$previous" ]; then point "$previous" "$former"; fi
  use "$1" "$2" || fail "the new version does not work"
  switching=""
  touch "$1"
}

require_hour() {
  if [ -z "$(readlink -e "$current" || true)" ] || same_bun "$1" || [ -n "$allow_stop" ]; then return; fi
  fail "it needs another Bun, so the product stops for some seconds: run it again with --stop" 76
}

# A file that is already there is used, because every one is verified below.
download() {
  local name
  for name in "$package" "$package.sha256" "$package.$(package_proof)"; do
    [ ! -s "$downloads/$name" ] || continue
    fetch_asset "$repository" "$commit" "$name" "$downloads/$name.part" \
      || fail "$name was not downloaded: did release-package.yml run for this commit?"
    mv "$downloads/$name.part" "$downloads/$name"
  done
}

forget_downloads() { rm -f "$downloads/$package" "$downloads/$package".*; }

# With a key of the releases, only its signature counts (035/AC-018.2). Without one, the attestation says
# that release-package.yml of main made these bytes, on a machine of GitHub. That workflow refuses a commit
# without its gates (AC-005.1). Neither check needs the token.
verify() {
  local home="$work/gh"
  (cd "$downloads" && sha256sum --check --strict --status "$package.sha256") \
    || { forget_downloads; fail "the checksum does not match"; }
  if [ "$(package_proof)" = sig ]; then
    signed_package "$downloads/$package" || { forget_downloads; fail "the signature does not match: the package was refused"; }
    return
  fi
  [ -x "$root/gh/current/gh" ] || fail "gh is missing: run setup.sh again"
  mkdir -p "$home"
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
  # The proof covers the content, and the content names its commit.
  grep -qx "$commit" "$work/$commit/RELEASE" || fail "the package is of another commit"
  local page
  for page in apps/web apps/backoffice-web; do
    [ -s "$work/$commit/$page/dist/index.html" ] || fail "the package has no $page"
  done
  # The former version is the way back. Its files are the same, so they stay as they are.
  if [ "$(readlink -e "$former" || true)" = "$release" ]; then rm -rf "${work:?}/$commit"; return; fi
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
    || fail "$name failed, and the version in use did not change: journalctl -u $name"
}

# ask SQL: as the administrator of PostgreSQL, in the database of the product, which has_data names first.
product_database=""
ask() { (cd / && runuser -u postgres -- psql --no-psqlrc -qtAX -v ON_ERROR_STOP=1 -d "$product_database" -c "$1"); }

# Only a database that no migration ever touched has nothing to copy. The version in use does not answer
# that: a first release that failed leaves none, and leaves its data.
has_data() {
  local answer
  product_database="$(sed -nE 's#^MIGRATION_DATABASE_URL=.*/([a-z_][a-z0-9_]*)(\?.*)?$#\1#p' /etc/xnurse/migrate.env)"
  [ -n "$product_database" ] || fail "/etc/xnurse/migrate.env names no database"
  answer="$(ask "SELECT to_regclass('public.\"SequelizeMeta\"') IS NOT NULL")" || fail "the database does not answer"
  [ "$answer" = t ]
}

back_up() {
  if ! has_data; then
    say "the database is empty, so there is nothing to copy"
    return
  fi
  job backup User=xnurse-backup EnvironmentFile=/etc/xnurse/backup.env \
    ReadWritePaths=/var/lib/xnurse/backups -- "$lib/backup.sh" backup
  copy="$(find /var/lib/xnurse/backups -maxdepth 1 -name 'xnurse-*.dump.age' -printf '%f\n' | sort | tail -n 1)"
}

# database NAME RELEASE COMMAND...: the rights of the owner of the tables stay in this job, under a user that
# exists only while it runs. The list of blocked names is readable by the group of the API, which needs it too.
database() {
  local name="$1" release="$2"
  shift 2
  migrating=yes
  job "$name" DynamicUser=yes SupplementaryGroups=xnurse-api EnvironmentFile=/etc/xnurse/migrate.env \
    "WorkingDirectory=$release" -- /usr/bin/env "PATH=$(bun_of "$release"):/usr/bin:/bin" HOME=/tmp \
    "NAME_GUARD_FILE=$name_guard" bun run "$@"
  migrating=""
}

# load_seeds RELEASE [--always]: only when they are not the ones that the database has (019/FR-013). A package
# from before `seed:release` loads its own in any case, and leaves no mark: the next release loads again.
load_seeds() {
  local release="$1"
  shift
  if grep -q '"seed:release":' "$release/package.json"; then
    database seed "$release" seed:release "$@"
  else
    migrating=yes
    ask 'COMMENT ON TABLE public."SequelizeMeta" IS NULL' || fail "the database does not answer"
    database seed "$release" seed
  fi
}

as_site() { (cd / && runuser -u xnurse-site -- "$@"); }

# prepare_pages RELEASE: gives the version its directory of public pages (039/FR-001). Nobody told it of the
# changes while another one was in use, so without its state it makes every page again, and the files stay
# until then. The user of the site makes the directory, because everything below that place is its own.
prepare_pages() {
  local own
  # The answers kept by another version, or by this one before it left, are not asked again.
  redis-cli -s /run/redis/redis-server.sock flushall >/dev/null 2>&1 || true
  own="$pages/$(basename "$1")"
  # A version from before the pages would never make them.
  grep -q SITE_PAGES_DIR "$1/infra/server/pm2/site.cjs" 2>/dev/null || return 0
  as_site mkdir -p -m 755 "$pages" "$own" && as_site rm -f "$own/.state.json" || return 1
  [ -L "$1/pages" ] || ln -s "$own" "$1/pages"
}

# What the database says that was done to it: how many migrations, and which seeds.
marks() {
  ask "SELECT count(*)::text || ' ' || coalesce(obj_description('public.\"SequelizeMeta\"'::regclass), '') FROM public.\"SequelizeMeta\""
}

# keep_pages RELEASE: when the new package makes the same public pages as the one in use (039/AC-002.4), they
# stay. The files are linked, not copied: every change of one writes another file and renames it.
keep_pages() {
  local in_use source own asset found=0
  in_use="$(readlink -e "$current")" || return 1
  cmp -s "$1/PAGES_FINGERPRINT" "$in_use/PAGES_FINGERPRINT" || return 1
  source="$pages/$(basename "$in_use")"
  own="$pages/$(basename "$1")"
  jq -e '.complete and .running == null' "$source/.state.json" >/dev/null 2>&1 || return 1
  as_site rm -rf "$own" && as_site cp -al "$source" "$own" || return 1
  # A page names the scripts of its build: with one of them missing, every page is made again.
  while read -r asset; do
    [ -f "$1/apps/site/.next/static/$asset" ] || { found=0; break; }
    found=1
  done < <(grep -rhoE --include='*.html' '/_next/static/[A-Za-z0-9_./~%()-]+\.(js|css|woff2)' "$own" \
    | sed -e 's#^/_next/static/##' -e 's/%5B/[/g' -e 's/%5D/]/g' | sort -u)
  if [ "$found" != 1 ]; then as_site rm -rf "$own" && as_site mkdir -m 755 "$own"; return 1; fi
  # The first start in use looks for what was published meanwhile (035/AC-016.3).
  as_site sh -c 'jq -c ".lastFullAt = null" "$1/.state.json" > "$1/.state.new" && mv "$1/.state.new" "$1/.state.json"' _ "$own"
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
  while read -r name; do
    [ -d "$releases/$name" ] || as_site rm -rf "${pages:?}/$name"
  done < <(find "$pages" -mindepth 1 -maxdepth 1 -type d -printf '%f\n' 2>/dev/null)
}

cmd_release() {
  local commit="$1" package="xnurse-$1.tar.zst" release="$releases/$1" tried="" done_before="" reused=""
  if [ "$(readlink -e "$current" || true)" = "$release" ]; then say "$commit is already in use"; return; fi
  announce "$commit"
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
  keep_stopped
  "$lib/bun.sh" "$release" > /dev/null || fail "its Bun was not installed"
  stage backup
  back_up
  stage migrate
  if has_data; then done_before="$(marks 2>/dev/null || true)"; fi
  database migrate "$release" db:migrate
  stage seed
  load_seeds "$release"
  say "the database is ready"
  prepare_pages "$release" || fail "the directory of the pages was not made"
  if [ -n "$done_before" ] && [ "$done_before" = "$(marks 2>/dev/null || true)" ] && keep_pages "$release"; then
    reused=yes
    say "the pages of the version in use stay"
  fi
  # PM2 starts a trial with the Bun it runs with, so another Bun is proven only by the start.
  if running && same_bun "$release"; then
    stage trial
    instances try "$release" ${reused:+--pages-ready} || fail "the trial failed, and nothing in use changed"
    tried=yes
  fi
  # The owner may have stopped or started the site meanwhile.
  keep_stopped
  switch_to "$release" "$release_grace"
  # Without a trial nobody made the pages, and a stopped site does not make them.
  if [ -z "$tried$reused" ] && [ "${#parts[@]}" -eq 1 ]; then
    instances pages || say "the pages were not all made: start the site in the panel"
  fi
  forget_downloads
  prune
  say "$commit is in use"
}

cmd_return() {
  local target left
  target="$(readlink -e "$former")" || fail "there is no former version"
  announce "$(basename "$target")" prepare
  require_hour "$target"
  keep_stopped
  # The version that the administrator leaves does not come back by itself (update.sh).
  left="$(basename "$(readlink -e "$current" || true)")"
  prepare_pages "$target" || say "its pages stay as they were: make them again in the backoffice"
  switch_to "$target" "$return_grace"
  printf '%s\n' "$left" "$left" "$left" >> /var/lib/xnurse/refused
  say "$(basename "$target") is in use again"
}

# 019/FR-013: loads the seeds also when they did not change, to put the catalog as it is in the version.
cmd_seed() {
  local release
  release="$(readlink -e "$current")" || fail "no version is in use"
  [ -s "$name_guard" ] || fail "$name_guard is missing"
  back_up
  load_seeds "$release" --always
  prepare_pages "$release" || fail "the seeds are loaded, and the directory of the pages was not made"
  # As after a release, every instance starts again and the site makes its pages from the new data.
  keep_stopped
  if ! { instances reload "${parts[@]}" && instances check "${parts[@]}"; }; then
    fail "the seeds are loaded, and the services did not reload: xnurse-instances check"
  fi
  [ "${#parts[@]}" -gt 1 ] || instances pages || say "the pages were not all made: start the site in the panel"
  say "the seeds of $(basename "$release") are loaded"
}

usage() { echo "usage: xnurse-release COMMIT [--stop] | return [--stop] | seed" >&2; exit 2; }

[ $# -ge 1 ] && [ $# -le 2 ] || usage
case "${2:-}" in '') ;; --stop) allow_stop=yes ;; *) usage ;; esac
[[ "$1" =~ ^([a-f0-9]{40}|return|seed)$ ]] || usage
[ "$1" != seed ] || [ $# -eq 1 ] || usage
[ "$(id -u)" -eq 0 ] || fail "run it with sudo" 2
kind=release
[ "$1" != return ] || kind="return"
exec 9>/run/xnurse-release.lock
flock -n 9 || fail "another release is running" 75
trap '' PIPE
trap 'exit 1' HUP INT TERM
trap finish EXIT
case "$1" in return) cmd_return ;; seed) cmd_seed ;; *) cmd_release "$1" ;; esac
