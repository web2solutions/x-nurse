#!/usr/bin/env bash
# 035/AC-006.1, NFR-002 (T-018): `xnurse-release` with the real product, in a disposable Ubuntu 24.04:
# refused packages, a first release that fails and the one after it, a release under load, one of a
# stopped site, one that fails in the trial, one that fails after it, two that are interrupted, another Bun, and the return. Needs Docker. It removes what it creates.
# Usage: infra/server/test/release-drill.sh
set -euo pipefail

# shellcheck source=infra/server/test/lab.sh
. "$(dirname "$0")/lab.sh"

sha() { printf "$1%.0s" $(seq 40); }
first="$(sha a)" second="$(sha b)" broken="$(sha c)" late="$(sha d)" other_bun="$(sha e)" renamed="$(sha f)" cut_short="$(sha 1)"
other_version=1.4.4
ids() { server bash -c 'pgrep -u xnurse-api,xnurse-site | sort | tr "\n" " "'; }
in_use() { server bash -c 'basename "$(readlink /opt/xnurse/current)"'; }
# offer COMMIT: puts the package where the command keeps its downloads. No package of a drill is on GitHub.
offer() { server bash -c 'cp /opt/xnurse/packages/xnurse-$1.* /var/lib/xnurse/downloads/ 2>/dev/null || true' _ "$1"; }
# release CODE TEXT MESSAGE ARGUMENT...: runs the command and compares its exit code and its words.
release() {
  local code="$1" text="$2" message="$3" out got=0
  shift 3
  offer "$1"
  out="$(server xnurse-release "$@" 2>&1)" || got=$?
  if [ "$got" -ne "$code" ]; then
    printf '%s\n' "$out" >&2
    server journalctl --no-pager -o cat -n 30 -u xnurse-release-migrate -u xnurse-release-seed -u xnurse-release-backup -u xnurse-api -u xnurse-site >&2
    fail "$message (exit $got, expected $code)"
  fi
  printf '%s\n' "$out" > /tmp/"$name".release
  expect "$text" "$out" "$message"
}

echo "== build"
build_package "$first" &
build=$!
start_server --sysctl net.ipv4.tcp_migrate_req=1 -v "$name:/package:ro"
started
server bash -c 'mkdir -p -m 700 /root/.ssh && ssh-keygen -q -t ed25519 -N "" -f /tmp/key && cp /tmp/key.pub /root/.ssh/authorized_keys'
out="$(server /repo/infra/server/setup.sh 2>&1)" || { printf '%s\n' "$out" >&2; fail "setup"; }
make_settings
wait "$build" || fail "the product was not built"
# The other versions are the same product. `broken` ends when it starts. `late` works in the trial, and
# not beside another instance, and it is from before `seed:release`. `other_bun` needs another Bun and brings other seeds.
# `renamed` is `first` under another name. All but these two share one copy of the dependencies: `first` proves it, and each would add minutes.
sums="$(curl -fsSL "https://github.com/oven-sh/bun/releases/download/bun-v$other_version/SHASUMS256.txt" \
  | sed -nE "s#^([a-f0-9]{64})  (bun-linux-(x64|aarch64)\.zip)\$#\1  bun-v$other_version/\2#p")"
[ "$(wc -l <<< "$sums")" -eq 2 ] || fail "no checksums of Bun $other_version"
server bash -c 'set -e
  store=/opt/xnurse/packages; mkdir "$store"; cd "$store"
  finish() { sha256sum "xnurse-$1.tar.zst" > "xnurse-$1.tar.zst.sha256"; echo "{}" > "xnurse-$1.tar.zst.sigstore.json"; }
  cp "/package/xnurse-$1.tar.zst" . && finish "$1"
  cp "xnurse-$1.tar.zst" "xnurse-$6.tar.zst" && finish "$6"
  shared=/opt/xnurse/shared; mkdir "$shared" /opt/xnurse/versions
  tar --zstd -C "$shared" -xf "/package/xnurse-$1.tar.zst"
  cd /opt/xnurse/versions && tar -C "$shared" --exclude=node_modules -cf - "$1" | tar -xf -
  (cd "$shared/$1" && find . -name node_modules -prune) | while read -r path; do ln -s "$shared/$1/$path" "$1/$path"; done
  pack() { echo "$2" > "$1/RELEASE"; mv "$1" "$2"; tar -cf - "$2" | zstd -q -T0 -1 -o "$store/xnurse-$2.tar.zst"; mv "$2" "$1"; (cd "$store" && finish "$2"); }
  serve="$1/apps/api/src/serve.ts"; cp "$serve" /var/tmp/serve.ts
  pack "$1" "$2"; pack "$1" "$9"
  echo "throw new Error(\"broken on purpose\");" > "$serve"; pack "$1" "$3"
  { echo "if (process.env.API_SHARED_PORT === \"on\") throw new Error(\"late on purpose\");"; cat /var/tmp/serve.ts; } > "$serve"
  cp "$1/package.json" /var/tmp/package.json; sed -i "/\"seed:release\":/d" "$1/package.json"; pack "$1" "$4"
  cp /var/tmp/package.json "$1/package.json"
  cp /var/tmp/serve.ts "$serve"; echo "changed on purpose" > "$1/seed/drill.txt"
  sed -i "s/$(cat "$1/.bun-version")/$7/g" "$1/package.json" "$1/.bun-version"; echo "$8" > "$1/infra/server/bun.sha256"; pack "$1" "$5"
  rm -rf /opt/xnurse/versions
' _ "$first" "$second" "$broken" "$late" "$other_bun" "$renamed" "$other_version" "$sums" "$cut_short"

echo "== refused packages (AC-005.1)"
release 1 "was not downloaded: did release-package.yml run" "a commit without a package is refused" "$(sha 0)"
offer "$first"
server bash -c 'echo x >> "/var/lib/xnurse/downloads/xnurse-$1.tar.zst"' _ "$first"
out="$(server xnurse-release "$first" 2>&1 || true)"
expect "the checksum does not match" "$out" "an altered package is refused"
[ -z "$(server ls -A /var/lib/xnurse/downloads)" ] || fail "an altered package was kept"
# The words "bundle version" come from GitHub's own program.
release 1 "bundle version" "GitHub's own program refuses a package that nobody attested" "$first"
[ -z "$(server ls -A /opt/xnurse/releases)" ] || fail "a refused package was opened"
[ -z "$(server ls -A /var/lib/xnurse/downloads)" ] || fail "a refused package was kept"
pass "they are neither opened nor kept"
# 035/AC-018.2: with a key of the releases, only its signature counts, and GitHub's program is not asked.
server bash -c 'ssh-keygen -q -t ed25519 -N "" -f /tmp/release && ssh-keygen -q -t ed25519 -N "" -f /tmp/other \
  && xnurse-settings release-key < /tmp/release.pub'
# signed_by KEY COMMIT: offers the package with a signature of that key.
signed_by() {
  offer "$2"
  server bash -c 'cd /var/lib/xnurse/downloads && ssh-keygen -q -Y sign -n xnurse-package -f "$1" "xnurse-$2.tar.zst"' _ "$1" "$2"
}
offer "$first"
release 1 "was not downloaded" "a package without a signature is refused" "$first"
signed_by /tmp/other "$first"
out="$(server xnurse-release "$first" 2>&1 || true)"
expect "the signature does not match" "$out" "a package signed with another key is refused"
signed_by /tmp/release "$renamed"
out="$(server xnurse-release "$renamed" 2>&1 || true)"
expect "holds another directory" "$out" "a signed package is opened, and one of another commit is refused"
[ -z "$(server ls -A /opt/xnurse/releases)" ] || fail "a refused package was opened"
server bash -c 'rm /etc/xnurse/release.signers /var/lib/xnurse/downloads/*'
pass "only the release key signs a package"
# No package of this drill can have a real attestation. From here a stand-in answers for that program,
# and it keeps what it was asked.
server bash -c 'mkdir /opt/xnurse/gh/stand-in && printf "#!/bin/sh\necho \"\$*\" >> /var/tmp/asked\n" > /opt/xnurse/gh/stand-in/gh \
  && chmod 755 /opt/xnurse/gh/stand-in/gh && install -m 666 /dev/null /var/tmp/asked && ln -sfn /opt/xnurse/gh/stand-in /opt/xnurse/gh/current'
release 1 "holds another directory" "a package that holds another commit is refused when it is opened" "$renamed"

catalog() { server bash -c "cd / && sudo -u postgres psql -qtA xnurse -c 'select count(*) from products'"; }
# What the last release did with the seeds.
seeds() { server journalctl -u xnurse-release-seed -o cat | grep '^seed:release: ' | tail -n 1; }
echo "== a first release that fails, and the next one"
release 3 "nothing is in use" "a first release that does not work leaves nothing in use" "$broken"
[ "$(catalog)" -gt 300 ] || fail "the release did not load the seeds"
expect "the seeds were loaded" "$(seeds)" "a release loads the seeds that the database lacks (019/AC-013.1)"
release 1 "backup failed, and the version in use did not change" "the next one does not go on without a copy of its data" "$first"
server bash -c 'set -e
  password="$(openssl rand -hex 24)"
  cd / && sudo -u postgres psql -qv ON_ERROR_STOP=1 >/dev/null <<< "CREATE ROLE xnurse_backup LOGIN BYPASSRLS PASSWORD '"'"'$password'"'"'; GRANT pg_read_all_data TO xnurse_backup;"
  key="$(age-keygen 2>&1 >/dev/null | sed -n "s/^Public key: //p")"
  (umask 077; printf "%s\n" PGHOST=127.0.0.1 PGUSER=xnurse_backup "PGPASSWORD=$password" PGDATABASE=xnurse HOME=/var/lib/xnurse/backups \
    BACKUP_DIR=/var/lib/xnurse/backups "AGE_RECIPIENT=$key" RCLONE_TARGET=/var/lib/xnurse/backups/outside > /etc/xnurse/backup.env)'
release 0 "$first is in use" "with a backup, the first version is in use" "$first"
expect "already has these seeds" "$(seeds)" "a release with the same seeds loads none (019/AC-013.2)"
out="$(server xnurse-release seed 2>&1)" || { echo "$out" >&2; fail "the seeds were not loaded"; }
expect "the seeds of $first are loaded" "$out" "the administrator loads the seeds with one command (019/AC-013.3)"
expect "the seeds were loaded" "$(seeds)" "also when they did not change"
state_of() { server jq -r "$2" "/opt/xnurse/releases/$1/pages/.state.json"; }
# pages_ready COMMIT: the site made every public page of that version, and none failed (039/FR-001).
pages_ready() {
  local end=$((SECONDS + 600))
  until server jq -e '.complete and .running == null and .lastFullAt' "/opt/xnurse/releases/$1/pages/.state.json" >/dev/null 2>&1; do
    [ "$SECONDS" -lt "$end" ] || fail "the pages of $1 were not made"
    sleep 2
  done
  [ "$(state_of "$1" '.failures | length')" -eq 0 ] || { state_of "$1" '.failures[:5]' >&2; fail "pages of $1 failed"; }
  [ "$(state_of "$1" .pages)" -ge 400 ] || fail "only $(state_of "$1" .pages) pages of $1"
  # Each language has its first page (032/FR-004), and `/` only sends the visitor to one of them.
  server runuser -u www-data -- grep -q '</html>' "/opt/xnurse/releases/$1/pages/en.html" || fail "nginx cannot read the English pages of $1"
  server runuser -u www-data -- grep -q '</html>' "/opt/xnurse/releases/$1/pages/pt.html" || fail "nginx cannot read the Portuguese pages of $1"
}
pages_ready "$first"
pass "$(state_of "$first" '"\(.pages) pages in \(.last.seconds) s"') with the first version, and nginx reads them"
expect "xn:read:" "$(server redis-cli -s /run/redis/redis-server.sock --scan)" "the public reads are in the cache"
expect ".dump.age" "$(server ls /var/lib/xnurse/backups/outside)" "the data was copied first"
expect "--source-ref refs/heads/main --deny-self-hosted-runners" "$(server cat /var/tmp/asked)" "the attestation of main was asked for"
[ "$(catalog)" -gt 300 ] || fail "the database has no catalog"
pass "the database has its catalog"

echo "== a release under load"
server /opt/xnurse/bun/current/bun /repo/infra/server/test/load.mjs 420 20 > /tmp/"$name".load &
visitors=$!
start=$SECONDS
release 0 "$second is in use" "the new version is in use" "$second"
expect "already has these seeds" "$(seeds)" "it loads no seed, because none changed"
took=$((SECONDS - start))
[ "$took" -lt 420 ] || fail "the load ended before the release"
wait "$visitors"
cat /tmp/"$name".load
expect " pages in " "$(server journalctl -t xnurse-release -o cat; cat /tmp/"$name".release)" "its pages were made before the change"
expect '"failures":{}' "$(cat /tmp/"$name".load)" "no request failed, in a release of $took s"

pages_ready "$second"
[ "$(state_of "$second" .last.reason)" = release ] || fail "the pages were not made again after the trial"
pass "and once again after it, for what changed in the middle"

echo "== a site that the owner stopped (AC-016.5)"
# site_stays_stopped COMMIT
site_stays_stopped() {
  [ "$(in_use)" = "$1" ] || fail "$1 is not in use"
  [ "$(server systemctl is-active xnurse-site || true)" = inactive ] || fail "the release started the site"
  if server ss -Hxl | grep -q /var/lib/xnurse-site/pm2; then fail "a PM2 of the site stayed"; fi
  if server ss -Hltn "( sport = :3100 or sport = :4100 )" | grep -q .; then fail "a site still listens"; fi
  expect "every instance runs $1" "$(server /usr/local/lib/xnurse/instances.sh check api 2>&1)" "the API runs $1, and the site stays stopped"
}
server systemctl stop xnurse-site
server /opt/xnurse/bun/current/bun /repo/infra/server/test/load.mjs 300 5 api > /tmp/"$name".api &
visitors=$!
start=$SECONDS
release 0 "a command stopped the site, so it stays stopped" "a release says that the site stays stopped" "$first"
[ $((SECONDS - start)) -lt 300 ] || fail "the load ended before the release"
expect "pages in" "$(cat /tmp/"$name".release)" "the site of the new version was tried all the same"
site_stays_stopped "$first"
# The trial made the pages. `lastFullAt` is only of a site in use.
expect "true null 0 true" "$(state_of "$first" '"\(.complete) \(.running) \(.failures | length) \(.pages >= 400)"')" "every page of $first is ready, with the site stopped"
server runuser -u www-data -- grep -q '</html>' "/opt/xnurse/current/pages/pt/peptides.html" || fail "nginx cannot read a page with the site stopped"
wait "$visitors"
expect '"failures":{}' "$(cat /tmp/"$name".api)" "no request of the API failed"
release 0 "$second is in use again" "a return keeps it stopped too" return
site_stays_stopped "$second"
# With the API stopped too there is no trial, so the pages come right after the change.
server systemctl stop xnurse-api
release 0 "a command stopped the site, so it stays stopped" "a release starts the API and leaves the site" "$first"
site_stays_stopped "$first"
expect "true 0" "$(state_of "$first" '"\(.complete) \(.failures | length)"')" "without a trial, the pages are made after the change"
release 0 "$second is in use again" "and the version of before comes back" return
until_check() { local end=$((SECONDS + 60)); until server /usr/local/lib/xnurse/instances.sh check >/dev/null 2>&1; do [ "$SECONDS" -lt "$end" ] || fail "the site does not start again"; sleep 2; done; }
offer "$first"
server xnurse-release "$first" > /tmp/"$name".cut 2>&1 &
pid=$!
until server systemctl --quiet is-active xnurse-site-trial; do kill -0 "$pid" 2>/dev/null || { cat /tmp/"$name".cut; fail "the release ended early"; }; sleep 0.1; done
server systemctl start xnurse-site
code=0; wait "$pid" || code=$?
[ "$code" -eq 1 ] && [ "$(in_use)" = "$second" ] || { cat /tmp/"$name".cut; fail "a site started during its trial (exit $code)"; }
until_check
pass "a command starts it again, also during its trial, and that release changes nothing"
# A site that ends by itself is not a choice of the owner.
server bash -c 'mkdir -p /run/systemd/system/xnurse-site.service.d && printf "[Service]\nRestart=no\n" > /run/systemd/system/xnurse-site.service.d/drill.conf
  systemctl daemon-reload && systemctl kill --signal=KILL xnurse-site && sleep 2; rm -r /run/systemd/system/xnurse-site.service.d; systemctl daemon-reload'
[ "$(server systemctl is-active xnurse-site || true)" = failed ] || fail "the site did not fail"
release 0 "$first is in use again" "a site that failed does not stop a return" return
expect "every instance runs $first" "$(server /usr/local/lib/xnurse/instances.sh check 2>&1)" "and the site runs again"
release 0 "$second is in use again" "the version of before comes back" return
pages_ready "$second"

echo "== a version that does not work (AC-006.1)"
before="$(ids)"
release 1 "the trial failed, and nothing in use changed" "the trial refuses a version that ends when it starts" "$broken"
[ "$before" = "$(ids)" ] && [ "$(in_use)" = "$second" ] || fail "the refused version changed something"
release 3 "the former version is back in" "a version that fails after the trial is replaced by the former one" "$late"
mark="$(server bash -c "cd / && sudo -u postgres psql -qtA xnurse -c \"select coalesce(obj_description('public.\\\"SequelizeMeta\\\"'::regclass), 'none')\"")"
[ "$mark" = none ] || fail "an older package left the mark of other seeds: $mark"
pass "a package from before the mark loads its seeds, and leaves none"
back_in_time() {
  local seconds
  seconds="$(server journalctl -t xnurse-release -o cat | sed -nE 's/.*is back in ([0-9]+) s.*/\1/p' | tail -n 1)"
  [ "$seconds" -le 30 ] || fail "the return took $seconds s, and not 30 at most (NFR-002)"
  [ "$(in_use)" = "$second" ] || fail "the former version is not in use"
  pass "the return took $seconds s"
}
back_in_time

echo "== interrupted releases"
# interrupt CODE CONDITION: ends the command when CONDITION is true in the server.
interrupt() {
  local pid code=0
  offer "$cut_short"
  server xnurse-release "$cut_short" > /tmp/"$name".cut 2>&1 &
  pid=$!
  until server bash -c "$2"; do kill -0 "$pid" 2>/dev/null || { cat /tmp/"$name".cut; fail "the release ended early"; }; sleep 0.1; done
  server pkill -TERM -f /usr/local/sbin/xnurse-release
  wait "$pid" || code=$?
  [ "$code" -eq "$1" ] || { cat /tmp/"$name".cut; fail "an interrupted release (exit $code, expected $1)"; }
  [ "$(in_use)" = "$second" ] || fail "the former version is not in use"
}
before="$(ids)"
interrupt 1 'systemctl --quiet is-active xnurse-release-migrate'
[ "$before" = "$(ids)" ] || fail "an interrupted migration changed an instance in use"
expect "THE DATABASE MAY HAVE CHANGED, and the version in use did not. The copy made before is xnurse-" \
  "$(cat /tmp/"$name".cut)" "during the migration, it changes no instance and names the copy"
copy="$(sed -nE 's/.*made before is (xnurse-[0-9TZ]+\.dump\.age).*/\1/p' /tmp/"$name".cut)"
server test -s "/var/lib/xnurse/backups/$copy" || fail "the copy exists"
interrupt 3 "[ \"\$(basename \"\$(readlink /opt/xnurse/current)\")\" = $cut_short ]"
expect "every instance runs $second" "$(server /usr/local/lib/xnurse/instances.sh check 2>&1)" "during the change, the former version comes back"
back_in_time

echo "== another Bun"
release 76 "run it again with --stop" "another Bun needs the word of the administrator" "$other_bun"
release 0 "$other_bun is in use" "with --stop it is in use" "$other_bun" --stop
expect "the seeds were loaded" "$(seeds)" "a release loads the seeds that changed (019/AC-013.1)"
expect "$other_version" "$(server /opt/xnurse/bun/current/bun --version)" "its Bun is in use too"
out="$(server /repo/infra/server/setup.sh 2>&1)" || { printf '%s\n' "$out" >&2; fail "setup"; }
expect "$other_version" "$(server /opt/xnurse/bun/current/bun --version)" "a new setup keeps the Bun of the release"
server ln -sfn /opt/xnurse/gh/stand-in /opt/xnurse/gh/current
[ "$(server bash -c 'ls /opt/xnurse/releases | wc -l')" -eq 3 ] || fail "three releases are kept"
pass "three releases are kept"
[ "$(server ls /opt/xnurse/releases)" = "$(server ls /var/lib/xnurse-site/pages)" ] || fail "the pages of a removed release stayed"
pass "and only their pages"

echo "== the former version, released again and returned to"
tree="$(server stat -c %i "/opt/xnurse/releases/$second")"
server mv /etc/xnurse/backup.env /etc/xnurse/backup.off
release 1 "backup failed" "a release of the former version that stops" "$second" --stop
server mv /etc/xnurse/backup.off /etc/xnurse/backup.env
[ "$tree" = "$(server stat -c %i "$(server readlink -e /opt/xnurse/former)")" ] || fail "the former version was replaced"
pass "the former version is still there"
release 76 "run it again with --stop" "the return to another Bun needs the same word" return
server /opt/xnurse/bun/current/bun /repo/infra/server/test/slow-post.mjs 300 > /tmp/"$name".hung &
hung=$!
sleep 1
start=$SECONDS
release 0 "$second is in use again" "the return works" return --stop
took=$((SECONDS - start))
[ "$took" -le 30 ] || fail "the return took $took s, and not 30 at most (NFR-002)"
pass "it took $took s, with a stop and a hung request"
wait "$hung"
pages_ready "$second"
[ "$(state_of "$second" .last.reason)" = start ] || fail "the pages of the returned version were not made again"
pass "its pages are made again"
expect "$(cat "$root/.bun-version")" "$(server /opt/xnurse/bun/current/bun --version)" "the former Bun is back"
if server bash -c 'for file in api migrate backup; do sed -nE "s/^(JOB_SECRET|MIGRATION_DATABASE_URL|PGPASSWORD)=//p" "/etc/xnurse/$file.env"; done > /tmp/secrets
  journalctl | grep -qFf /tmp/secrets'; then fail "the journal holds a secret"; fi
pass "the journal holds no secret"
if server bash -c 'journalctl -u xnurse-site -u xnurse-site-trial -o cat | grep -m 3 -E "EROFS|EACCES"'; then fail "the site writes where it may not"; fi
pass "the site writes only where it may"
rm -f /tmp/"$name".*
history="$(server jq -r '"\(.kind) \(.code)"' /var/lib/xnurse/releases.jsonl | sort | uniq -c)"
for each in "release 0" "release 1" "release 3" "return 0"; do expect "$each" "$history" "the panel knows of a result: $each"; done
if server test -e /run/xnurse-release.json; then fail "a release that ended is still announced"; fi
echo "release drill: every check passed"
