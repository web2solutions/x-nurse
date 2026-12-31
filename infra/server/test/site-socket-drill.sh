#!/usr/bin/env bash
# 035/FR-016, 039/FR-002 (T-014): the units of the public site in a disposable Ubuntu 24.04 with systemd.
# The socket starts the real launcher, which ends when nothing asks for it. A small program stands in
# for Next. Needs Docker. It removes what it creates.
# Usage: infra/server/test/site-socket-drill.sh
set -euo pipefail

# shellcheck source=infra/server/test/lab.sh
. "$(dirname "$0")/lab.sh"

start_server
started
version="$(cat "$root/.bun-version")"
docker create --name "$name-build" "oven/bun:$version" >/dev/null
binary="$(mktemp -d)"
docker cp "$name-build:/usr/local/bin/bun" "$binary/bun" >/dev/null
release=/opt/xnurse/releases/drill
server mkdir -p /opt/xnurse/bun/current /etc/xnurse "$release/tools/tooling" "$release/infra/server" \
  "$release/apps/site/node_modules/next/dist/bin"
docker cp "$binary/bun" "$name-server:/opt/xnurse/bun/current/bun" >/dev/null
rm -rf "$binary"
docker cp "$root/tools/tooling/application-runtime.cjs" "$name-server:$release/tools/tooling/" >/dev/null
server bash -c "set -e
  cp -r /repo/infra/server/pm2 $release/infra/server/
  cp /repo/.bun-version $release/
  ln -s $release /opt/xnurse/current
  useradd --system --user-group --no-create-home xnurse-site
  printf 'APP_ENV=production\n' > /etc/xnurse/site.env
  echo '{}' > $release/apps/site/package.json
  echo '{\"name\":\"next\"}' > $release/apps/site/node_modules/next/package.json
  cp /repo/infra/server/files/xnurse-site.socket /repo/infra/server/files/xnurse-site-proxy.service \
    /repo/infra/server/files/xnurse-site.service /etc/systemd/system/
  mkdir /etc/systemd/system/xnurse-site.service.d
  printf '[Service]\nEnvironment=SITE_IDLE_EXIT_SECONDS=2\n' > /etc/systemd/system/xnurse-site.service.d/drill.conf"
# What stands in for Next: it answers on the given port, and /work keeps the generator busy for a while.
docker exec -i "$name-server" bash -c "cat > $release/apps/site/node_modules/next/dist/bin/next.js" <<'JS'
const { createServer } = require('node:http');
let until = 0;
globalThis[Symbol.for('x-coach.static-pages')] = { busy: () => Date.now() < until };
// As the generator of a version on trial: it leaves every page made.
if (process.env.SITE_PAGES_TRIAL === 'on') {
  require('node:fs').writeFileSync(`${process.env.SITE_PAGES_DIR}/.state.json`, JSON.stringify({
    complete: true, running: null, failures: [], last: { pages: 1, seconds: 0 }, api: process.env.API_ORIGIN,
  }));
}
createServer((request, response) => {
  if (request.url === '/work') until = Date.now() + 15000;
  response.end(`answer of ${process.pid}`);
}).listen(Number(process.argv[process.argv.indexOf('--port') + 1]), '127.0.0.1');
JS
server systemctl daemon-reload
server systemctl enable --now xnurse-site.socket >/dev/null 2>&1

state() { server systemctl show -p ActiveState --value "$1"; }
ask() { server curl --silent --max-time 30 "http://127.0.0.1:3100$1" || true; }
wait_state() { # wait_state UNIT STATE SECONDS
  local end=$((SECONDS + $3))
  until [ "$(state "$1")" = "$2" ]; do [ "$SECONDS" -lt "$end" ] || return 1; sleep 0.5; done
}

[ "$(state xnurse-site)" = inactive ] || fail "the program runs before a question"
pass "with the socket waiting, no program runs"
start=$SECONDS
first="$(ask /)"
expect "answer of" "$first" "the first question starts the program and gets its answer ($((SECONDS - start)) s)"
wait_state xnurse-site inactive 20 || fail "the program did not end for lack of work"
[ "$(state xnurse-site.socket)" = active ] && [ "$(state xnurse-site-proxy)" != failed ] || fail "the socket does not wait again"
pass "it ends when nothing asks for it, and the socket waits"
second="$(ask /)"
expect "answer of" "$second" "the next question starts it again"
[ "$first" != "$second" ] || fail "the program did not end between the questions"
ask /work >/dev/null
sleep 10
[ "$(state xnurse-site)" = active ] || fail "it ended while it made pages"
wait_state xnurse-site inactive 20 || fail "it did not end after the work"
pass "it stays while it makes pages, and ends after"

ask / >/dev/null
server systemctl stop xnurse-site.service
[ "$(state xnurse-site)" = inactive ] || fail "a stop leaves the program as failed"
expect "answer of" "$(ask /)" "a stopped program starts at the next question"
server systemctl stop xnurse-site.socket xnurse-site.service
[ -z "$(ask /)" ] || fail "a stopped site still answers"
pass "with the socket stopped, nothing starts"

server systemctl start xnurse-site.socket
server mv "$release/infra/server/pm2/site.cjs" /tmp/launcher
[ -z "$(ask /)" ] || fail "a program that cannot start answers"
sleep 15
server cp /tmp/launcher "$release/infra/server/pm2/site.cjs"
echo "after a broken version: socket=$(state xnurse-site.socket) site=$(state xnurse-site) proxy=$(state xnurse-site-proxy)"
server systemctl show -p Result xnurse-site.socket
expect "answer of" "$(ask /)" "a version that starts again answers, with no repair by hand"
# The setup of a server that has the former unit, with the functions of setup.sh as they are.
server systemctl stop xnurse-site.socket xnurse-site.service
# A server of before never had the socket.
server systemctl disable xnurse-site.socket >/dev/null 2>&1
server rm -rf /etc/systemd/system/xnurse-site{.socket,-proxy.service,.service,.service.d}
server bash -c 'printf "%s\n" "[Service]" "# ExecStart once ran bin/pm2." "ExecStart=/bin/sleep 600" "[Install]" "WantedBy=multi-user.target" \
  > /etc/systemd/system/xnurse-site.service && systemctl daemon-reload && systemctl enable --now xnurse-site >/dev/null 2>&1'
set_up() {
  server bash -c 'set -euo pipefail
    files=/repo/infra/server/files state=/var/lib/xnurse-setup changes=0
    mkdir -p "$state"
    for name in fail changed put activate put_unit set_site_units; do
      eval "$(sed -n "/^$name() {.*}\$/p;/^$name() {[^}]*\$/,/^}/p" /repo/infra/server/setup.sh)"
    done
    set_site_units
    echo "changes: $changes"'
}
set_up >/dev/null
[ "$(state xnurse-site)" = inactive ] || fail "the former site stays up"
[ "$(state xnurse-site.socket)" = active ] || fail "the socket does not wait"
[ "$(server systemctl is-enabled xnurse-site 2>/dev/null || true)" != enabled ] || fail "the program still starts with the server"
expect "answer of" "$(ask /)" "a server with the former unit changes to the socket"
server systemctl stop xnurse-site.service
expect "changes: 0" "$(set_up)" "a second run changes nothing"
# The release, with the functions of instances.sh as they are.
new=/opt/xnurse/releases/new
server bash -c 'set -e
  release=/opt/xnurse/releases/drill new=/opt/xnurse/releases/new pages=/var/lib/xnurse-site/pages
  printf "API_ORIGIN=http://127.0.0.1:8788\n" >> /etc/xnurse/site.env
  cp -a "$release" "$new"
  install -d -m 755 -o xnurse-site -g xnurse-site "$pages" "$pages/new"
  ln -sfn "$pages/new" "$new/pages"'
# run COMMAND: in a shell that has the functions of the script.
run() {
  server bash -c 'set -uo pipefail
    bun=/opt/xnurse/bun/current/bun current=/opt/xnurse/current
    site_url=http://127.0.0.1:3100 site_trial_port=4100 site_trial=xnurse-site-trial
    for name in fail answers start_site_trial check_site cmd_reload; do
      eval "$(sed -n "/^$name() {.*}\( #.*\)\?\$/p;/^$name() {[^}]*\( #.*\)\?\$/,/^}/p" /repo/infra/server/instances.sh)"
    done
    '"$1"
}
out="$(run "start_site_trial $new 9788" 2>&1)" || { echo "$out" >&2; fail "the trial"; }
for _ in $(seq 40); do server test -s /var/lib/xnurse-site/pages/new/.state.json && break; sleep 0.5; done
expect '"api":"http://127.0.0.1:9788"' "$(server cat /var/lib/xnurse-site/pages/new/.state.json)" \
  "the new version makes its pages beside the one in use, with the API on trial"
server systemctl stop xnurse-site-trial

server ln -sfn "$new" /opt/xnurse/current
out="$(run "cmd_reload site && check_site $new" 2>&1)" || { echo "$out" >&2; fail "the reload"; }
[ "$(server readlink "/proc/$(server systemctl show -p MainPID --value xnurse-site)/cwd")" = "$new" ] || fail "another version runs"
pass "a reload starts the program of the version in use"
echo "site socket drill: every check passed"
