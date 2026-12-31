#!/usr/bin/env bash
# 035/AC-002.1, AC-003.1, AC-003.2 (T-004): runs infra/server/setup.sh in a disposable Ubuntu 24.04
# with systemd, from an SSH client in another container. Needs Docker. It removes what it creates.
# Usage: infra/server/test/setup-drill.sh
set -euo pipefail

# shellcheck source=infra/server/test/lab.sh
. "$(dirname "$0")/lab.sh"

client() { docker exec "$name-client" "$@"; }
setup() { server env "FIREWALL_RETURN_SECONDS=${1:-300}" /repo/infra/server/setup.sh 2>&1; }
# The rules admit six new sessions a minute from one address. The drill needs more, so it clears
# the count before each one, except where it tests that limit.
clear_count() {
  server nft 'flush set inet xnurse ssh4; flush set inet xnurse ssh6' 2>/dev/null || true
}
# Without a limit, a session whose address is closed in the middle waits for ever.
sign_in() { # sign_in USER COMMAND [ADDRESS]
  clear_count
  client timeout 30 ssh -i /root/key -o IdentitiesOnly=yes -o StrictHostKeyChecking=no \
    -o UserKnownHostsFile=/dev/null -o LogLevel=ERROR -o ConnectTimeout=4 -o BatchMode=yes "$1@${3:-server}" "$2" 2>&1
}
reaches() { client nc -z -w 2 "$1" "$2" 2>/dev/null; }

# Everything the setup may touch: content, mode, owner, and time of the files, and the state.
snapshot() {
  server bash -c '
    find /etc /opt/xnurse /home/admin /root /var/lib/xnurse /var/lib/xnurse-setup -xdev \
      -printf "%p %m %U:%G %T@ %l\n" | sort
    find /etc /opt/xnurse /home/admin /var/lib/xnurse-setup -xdev -type f -exec sha256sum {} + | sort -k 2
    dpkg-query -W; getent passwd; getent group; nft --stateless --terse list table inet xnurse
    systemctl list-unit-files --no-legend; systemctl list-timers --all --no-legend | grep -c xnurse || true
    for unit in ssh nginx postgresql@16-main redis-server postfix fail2ban systemd-journald; do
      systemctl show -p ActiveEnterTimestampMonotonic,ActiveState "$unit"
    done'
}

# Docker leaves this capability out, and a real server has it: the copy of the mail reads with it (048/FR-023).
start_server --cap-add DAC_READ_SEARCH
docker run -d --name "$name-client" --network "$name" "$image" sleep infinity >/dev/null

server shellcheck -S warning -x --source-path=/repo /repo/infra/server/{setup,backup,bun,instances,package,release,release-gate}.sh /repo/infra/server/test/{lab,setup-drill,instances-drill,release-drill}.sh
pass "shellcheck"
client ssh-keygen -q -t ed25519 -N '' -C owner -f /root/key
client cat /root/key.pub | docker exec -i "$name-server" bash -c 'mkdir -p -m 700 /root/.ssh
  { printf "no-pty,command=\"echo use admin\" "; cat; } > /root/.ssh/authorized_keys'
started

echo "== first run, and the return of the rules"
out="$(setup 15)" || { printf '%s\n' "$out" >&2; fail "first run"; }
expect "firewall rules, until confirm" "$out" "the first run ends and arms the return"
server nft list table inet xnurse >/dev/null && pass "the rules are loaded"
sleep 18
if server nft list table inet xnurse >/dev/null 2>&1; then fail "the rules return"; fi
pass "without confirm the rules are gone"

echo "== confirm and close-root"
client bash -c 'ssh -i /root/key -o IdentitiesOnly=yes -o StrictHostKeyChecking=no -o LogLevel=ERROR \
  -o UserKnownHostsFile=/dev/null admin@server "sleep 25; sudo /repo/infra/server/setup.sh confirm" > /tmp/old 2>&1' &
old=$!
sleep 2
expect "changes" "$(setup)" "the setup runs again after the return"
wait "$old" || true
expect "older than the rules" "$(client cat /tmp/old)" "a session older than the rules cannot confirm"
expect "session of admin" "$(server /repo/infra/server/setup.sh confirm 2>&1 || true)" "root cannot confirm"
expect "session of admin" "$(server /repo/infra/server/setup.sh close-root 2>&1 || true)" "root cannot close root"
expect "use admin" "$(sign_in root true)" "root still signs in before close-root"
expect "confirm the firewall rules first" "$(sign_in admin 'sudo /repo/infra/server/setup.sh close-root' || true)" "root does not close before confirm"
expect "rules stay" "$(sign_in admin 'sudo /repo/infra/server/setup.sh confirm')" "a new session of admin confirms"
expect "only admin" "$(sign_in admin 'sudo /repo/infra/server/setup.sh close-root')" "admin closes root"

echo "== a second run changes nothing (AC-002.1)"
before="$(snapshot)"
expect "setup: 0 changes" "$(setup)" "the second run reports no change"
after="$(snapshot)"
[ "$before" = "$after" ] || { diff <(echo "$before") <(echo "$after") >&2 || true; fail "the second run changed something"; }
pass "files, packages, users, rules, and services are the same"

echo "== administration (AC-003.2)"
expect "(publickey)" "$(sign_in root true || true)" "root is refused, and only a key is accepted"
expect "(publickey)" "$(clear_count; client ssh -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null \
  -o LogLevel=ERROR -o BatchMode=yes -o PubkeyAuthentication=no admin@server true 2>&1 || true)" "a password is not offered"
expect "uid=0" "$(sign_in admin 'sudo id')" "admin has sudo"

echo "== ports (AC-003.1, inside the network of the drill)"
server bash -c 'for port in 80 443 5432 8788; do (nc -6 -lk "$port" >/dev/null 2>&1 &) ; (nc -4 -lk "$port" >/dev/null 2>&1 &) ; done'
address4="$(docker inspect -f "{{(index .NetworkSettings.Networks \"$name\").IPAddress}}" "$name-server")"
address6="$(docker inspect -f "{{(index .NetworkSettings.Networks \"$name\").GlobalIPv6Address}}" "$name-server")"
for address in "$address4" "$address6"; do
  clear_count
  reaches "$address" 22 || fail "22 answers on $address"
  reaches "$address" 80 || fail "80 answers on $address"
  reaches "$address" 443 || fail "443 answers on $address"
  if reaches "$address" 8788; then fail "8788 is closed on $address"; fi
  if reaches "$address" 5432; then fail "5432 is closed on $address"; fi
done
pass "22, 80 and 443 answer; 5432 and 8788 do not, on IPv4 and IPv6"
for address in "$address4" "$address6"; do
  clear_count
  open="$(client bash -c 'open=0
    for _ in 1 2 3 4 5 6 7 8 9; do if nc -z -w 1 "$1" 22 2>/dev/null; then open=$((open + 1)); fi; done
    echo "$open"' _ "$address")"
  case "$open" in 6 | 7) ;; *) fail "six new sessions a minute on $address, not $open" ;; esac
done
pass "22 accepts about six quick sessions from one address, on IPv4 and IPv6"

echo "== services"
expect "xnurse-setup" "$(server ls /var/lib)" "state directory"
expect "$(cat "$root/.bun-version")" "$(server bash -c '/opt/xnurse/bun/current/bun --version')" "Bun of .bun-version"
expect "$(sed -nE 's/.*gh_([0-9.]+)_linux_amd64.*/gh version \1 /p' "$root/infra/server/gh.sha256")" "$(server /opt/xnurse/gh/current/gh --version)" "gh of gh.sha256"
expect "usage: xnurse-release" "$(server xnurse-release 2>&1 || true)" "the release command is installed"
expect "localhost|1GB|40|8MB" "$(server bash -c "cd / && sudo -u postgres psql -qtAX -F '|' -c \"select current_setting('listen_addresses'), current_setting('shared_buffers'), current_setting('max_connections'), current_setting('work_mem')\"")" "PostgreSQL has its limits"
expect "Currently banned" "$(server fail2ban-client status sshd)" "fail2ban watches sshd"
expect "86400" "$(server fail2ban-client get sshd bantime)" "fail2ban closes for a day"
expect 'Automatic-Reboot-Time "07:00"' "$(server apt-config dump)" "automatic restart at 07:00"
expect "1" "$(server bash -c 'eval "$(apt-config shell run APT::Periodic::Unattended-Upgrade)"; echo "$run"')" "security updates install by themselves (NFR-005)"
for _ in 1 2 3; do sign_in intruder true "$address6" >/dev/null || true; done
sleep 3
expect "refused" "$(sign_in admin true "$address6" || true)" "three failures close the address, also for a good key"
expect "1" "$(server fail2ban-client unban --all)" "one address was closed"
for user in xnurse-api xnurse-site xnurse-jobs xnurse-backup; do
  expect "nologin" "$(server getent passwd "$user")" "$user has no shell"
done

expect "enabled" "$(server systemctl is-enabled xnurse-site.socket)" "the site waits for a question (035/FR-016)"
[ "$(server systemctl is-active xnurse-site || true)" = inactive ] || fail "the program of the site runs before a release"
pass "no program of the site runs"

echo "== the mail (048/T-005)"
domain=x-coach.app
# talk ADDRESS LINE...: one line of the conversation at a time, from outside the server.
talk() {
  client bash -c 'exec 3<>"/dev/tcp/$1/25"; shift
    answer() { local line; while IFS= read -r -t 10 line <&3; do echo "$line"; case "$line" in ???-*) ;; *) break ;; esac; done; }
    answer; for line; do printf "%s\r\n" "$line" >&3; case "$line" in Subject:*|"") ;; *) answer ;; esac; done' _ "$@" 2>&1
}
letter() { talk "$address4" "EHLO outside.example.test" "MAIL FROM:<ana@example.test>" "RCPT TO:<$1>" DATA "Subject: drill" "" . QUIT; }
letters() { server bash -c 'find /var/mail/xnurse -path "*/contato/new/*" -type f | wc -l'; }
expect "all" "$(server postconf -h inet_interfaces)" "Postfix receives from outside"
letter "contato@$domain" > /dev/null
for _ in 1 2 3 4 5 6 7 8 9 10; do [ "$(letters)" = 1 ] && break; sleep 1; done
[ "$(letters)" = 1 ] || fail "a message to a named address arrives (AC-021.1)"
pass "a message to a named address arrives"
expect "User unknown" "$(letter "nobody@$domain")" "another address of the domain is refused"
expect "Relay access denied" "$(letter someone@elsewhere.example.test)" "the server relays for nobody outside"
if talk "$address4" "EHLO outside.example.test" QUIT | grep -q STARTTLS; then fail "no TLS without a certificate"; fi
server bash -c 'live=/etc/letsencrypt/live/mail.x-coach.app; mkdir -p "$live"
  openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj /CN=mail.x-coach.app -keyout "$live/privkey.pem" -out "$live/fullchain.pem" 2>/dev/null'
expect "postfix uses its settings" "$(setup)" "the setup takes the certificate"
expect "STARTTLS" "$(talk "$address4" "EHLO outside.example.test" QUIT)" "and senders can encrypt"
server rm -rf /etc/letsencrypt/live
setup > /dev/null
expect "Currently banned" "$(server fail2ban-client status postfix)" "fail2ban watches the mail"
expect "xnurse-mail-retention.timer" "$(server systemctl list-timers --all --no-legend)" "old mail is removed every day"
server bash -c 'box=/var/mail/xnurse/x-coach.app/contato/cur; printf x > "$box/old:2,S"; touch -d "91 days ago" "$box/old:2,S"'
server systemctl start xnurse-mail-retention.service
server test ! -e "/var/mail/xnurse/x-coach.app/contato/cur/old:2,S" || fail "a message of 91 days is removed (AC-022.1)"
[ "$(letters)" = 1 ] || fail "a new message stays"
pass "only the old message left"
server bash -c 'age-keygen -o /root/mail.key 2>/dev/null
  printf "BACKUP_DIR=/var/lib/xnurse/backups\nRCLONE_TARGET=none\nPGDATABASE=xnurse\nAGE_RECIPIENT=%s\n" "$(age-keygen -y /root/mail.key)" > /etc/xnurse/backup.env'
server systemctl start xnurse-mail-backup.service || { server journalctl -u xnurse-mail-backup --no-pager | tail -n 20; fail "the mail copy"; }
server bash -c 'AGE_IDENTITY_FILE=/root/mail.key /usr/local/lib/xnurse/backup.sh mail-restore /var/lib/xnurse/backups/xnurse-mail-*.tar.age /root/restored' >/dev/null
expect "Subject: drill" "$(server bash -c 'grep -rh "^Subject:" /root/restored')" "the copy of the mail can be restored (AC-023.1)"
server rm -rf /root/restored /root/mail.key /etc/xnurse/backup.env
server bash -c 'rm -f /var/lib/xnurse/backups/xnurse-mail-* /var/lib/xnurse/backups/.mail-lock'

echo "== the cache (039/FR-006)"
cache() { server runuser -u "$1" -- redis-cli -s /run/redis/redis-server.sock "${@:2}" 2>&1 || true; }
[ "$(cache xnurse-api ping)" = PONG ] || fail "the API reaches the cache"
expect "Permission denied" "$(cache xnurse-site ping)" "only the API reaches the cache"
if server ss -Hltn | grep -q ':6379 '; then fail "the cache listens on the network"; fi
expect "134217728" "$(cache xnurse-api config get maxmemory)" "the cache has a limit"
server systemctl restart redis-server
[ "$(cache xnurse-api ping)" = PONG ] || fail "the API reaches the cache after a restart"
pass "a restart keeps the socket for the API"

echo "== the public pages (039/FR-001)"
server bash -c 'set -e
  live=/etc/letsencrypt/live/x-coach.app; mkdir -p "$live"
  openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj /CN=x-coach.app -addext subjectAltName=DNS:x-coach.app \
    -keyout "$live/privkey.pem" -out "$live/fullchain.pem" 2>/dev/null
  for name in current former; do mkdir -p "/opt/fake/$name/apps/site/.next/static/chunks"; done
  mkdir -p /opt/fake/current/apps/site/public/art /var/lib/xnurse-site/pages/one/{en/peptides,molecula}
  chown -R xnurse-site:xnurse-site /var/lib/xnurse-site/pages
  cd /var/lib/xnurse-site/pages/one
  echo "home page" > en.html; echo "one item" > "en/peptides/bpc 157.html"; echo "[]" > en/busca.json
  echo atoms > molecula/bpc.txt; echo secret > .state.json; gzip -k en.html
  ln -s /var/lib/xnurse-site/pages/one /opt/fake/current/pages
  echo new > /opt/fake/current/apps/site/.next/static/chunks/new.js
  echo old > /opt/fake/former/apps/site/.next/static/chunks/old.js
  echo png > /opt/fake/current/apps/site/public/art/a.png
  ln -s /opt/fake/current /opt/xnurse/current; ln -s /opt/fake/former /opt/xnurse/former'
expect "nginx uses its settings" "$(setup)" "the site opens once its certificate exists"
page() { server curl -s --cacert /etc/letsencrypt/live/x-coach.app/fullchain.pem --resolve x-coach.app:443:127.0.0.1 "${@:2}" "https://x-coach.app$1"; }
code() { page "$1" -o /dev/null -w '%{http_code}'; }
# No program of the site runs here, so a page that opens is a file.
expect "home page" "$(page /en)" "the first page is a file"
expect "location: https://x-coach.app/pt?a=1" "$(page '/?a=1' -D - -o /dev/null -H 'accept-language: pt-BR,pt;q=0.9,en;q=0.8')" "a Portuguese browser goes to Portuguese (032/FR-005)"
expect "location: https://x-coach.app/en" "$(page / -D - -o /dev/null -H 'accept-language: fr,pt;q=0.5')" "any other goes to English"
expect "one item" "$(page /en/peptides/bpc%20157?q=1)" "so is a page with a space and a selection"
headers="$(page /en -D - -o /dev/null -H 'accept-encoding: gzip')"
expect "content-encoding: gzip" "$headers" "it goes out compressed"
expect "cache-control: no-cache" "$headers" "it is asked again each time"
expect "x-frame-options: DENY" "$headers" "it has its protection headers"
expect "x-robots-tag: noindex" "$(page /molecula/bpc -D -)" "a structure stays out of the searches"
expect "cache-control: no-cache" "$(page /molecula/bpc -D -)" "and a published change of it shows on the next load"
expect "content-type: application/json" "$(page /en/busca.json -D -)" "the index of the search is a file"
expect "new" "$(page /_next/static/chunks/new.js)" "the scripts of this version are files"
expect "immutable" "$(page /_next/static/chunks/old.js -D -)" "and the ones of the former version too"
expect "png" "$(page /art/a.png)" "and the pictures"
[ "$(code /.state.json)" = 404 ] || fail "the state of the pages is not public"
[ "$(code /internal/refresh)" = 404 ] || fail "the call of the API is not public"
[ "$(code /unknown)" = 404 ] || fail "what has no file is not found"
[ "$(code /_next/static/../../pages/.state.json)" != 200 ] || fail "a path does not leave its directory"
pass "what has no file is not found, and the state stays private"
expect "200 200" "$(server bash -c 'cat > /tmp/many <<< "$(for _ in $(seq 200); do echo "url = https://x-coach.app/en"; echo "output = /dev/null"; done)"
  curl -s --cacert /etc/letsencrypt/live/x-coach.app/fullchain.pem --resolve x-coach.app:443:127.0.0.1 -K /tmp/many -w "%{http_code}\n" | sort | uniq -c | xargs')" "no limit cuts who opens many pages"
server rm -rf /opt/fake /opt/xnurse/current /opt/xnurse/former /var/lib/xnurse-site/pages /etc/nginx/sites-enabled/x-coach.app.conf /etc/letsencrypt/live
server systemctl reload nginx
setup > /dev/null

echo "== failures"
server bash -c 'cp -r /repo /tmp/broken && rm -rf /opt/xnurse/bun/* && sed -i "s/^./f/;s/^f./00/" /tmp/broken/infra/server/bun.sha256'
expect "checksum of Bun does not match" "$(server bash /tmp/broken/infra/server/setup.sh 2>&1 || true)" "a wrong Bun is refused"
[ -z "$(server ls /opt/xnurse/bun)" ] || fail "a wrong Bun is not installed"
server bash -c 'cp /repo/infra/server/bun.sha256 /tmp/broken/infra/server/ && echo "Nonsense yes" >> /tmp/broken/infra/server/files/sshd.conf'
expect "sshd refuses" "$(server bash /tmp/broken/infra/server/setup.sh 2>&1 || true)" "a wrong sshd setting is refused"
server sshd -t && server cmp /repo/infra/server/files/sshd.conf /etc/ssh/sshd_config.d/10-xnurse.conf
pass "the former sshd setting stays"
expect "setup: 0 changes" "$(setup)" "the setup is complete again"

echo "== the automatic release (AC-005.2)"
# A copy with a release that only answers: release-drill.sh covers the real one.
server bash -c 'mkdir -p /opt/update/bin && cp /repo/infra/server/{update,release-source}.sh /opt/update/ && rm -f /var/lib/xnurse/refused
  printf "#!/bin/sh\necho %040d refs/heads/main | tr \" \" \"\t\"\n" 7 > /opt/update/bin/git
  printf "#!/bin/sh\nexit 0\n" > /opt/update/bin/curl
  printf "#!/bin/sh\necho release asked\nexit 1\n" > /opt/update/release.sh
  chmod +x /opt/update/bin/* /opt/update/*.sh'
update() { server env PATH=/opt/update/bin:/usr/sbin:/usr/bin:/sbin:/bin /opt/update/update.sh "$@" 2>&1 || true; }
[ "$(update)" = "release asked" ] || fail "a server without a refused version does not release"
pass "the first version is released, with no refused version before it"
update > /dev/null; update > /dev/null
[ -z "$(update)" ] || fail "a version that failed three times is tried again"
pass "a version that failed three times waits for the next promotion"
expect '"state":"refused"' "$(server cat /var/lib/xnurse/update.json)" "the panel can tell why"
server touch /var/lib/xnurse/update-off
server rm /var/lib/xnurse/refused
[ -z "$(update)" ] || fail "a release came while they are off"
expect '"state":"ready"' "$(server cat /var/lib/xnurse/update.json)" "while they are off, the panel knows of a new version"
expect "release asked" "$(update now)" "the administrator installs it all the same"
server rm -rf /opt/update /var/lib/xnurse/{refused,update-off,update.json}

# failing NAME PATTERN: the program NAME fails when its arguments match PATTERN.
failing() {
  server bash -c 'mkdir -p /opt/stub; real="$(command -v "$1")"
    printf "#!/bin/bash\n[[ \"\$*\" == %s ]] && exit 1\nexec %s \"\$@\"\n" "$2" "$real" > "/opt/stub/$1"
    chmod +x "/opt/stub/$1"' _ "$1" "$2"
}
stubbed="PATH=/opt/stub:/usr/sbin:/usr/bin:/sbin:/bin"
heal() { server rm -rf /opt/stub; }
variant=/opt/variant/infra/server
new_rules() { server sed -i -E "s/ct count over [0-9]+/ct count over $1/" $variant/files/nftables.conf; }
live() { server nft list table inet xnurse; }
server bash -c 'mkdir /opt/variant && cp -r /repo/. /opt/variant'

echo "== a service that does not take its settings (XNU-370)"
server sed -i 's/^bantime = 1d/bantime = 2d/' $variant/files/fail2ban.local
failing systemctl '*restart*fail2ban*'
expect "fail2ban did not take" "$(server env "$stubbed" $variant/setup.sh 2>&1 || true)" "a failed restart stops the setup"
heal
expect "fail2ban uses its settings" "$(server $variant/setup.sh 2>&1)" "the next run repeats the restart"
expect "172800" "$(server fail2ban-client get sshd bantime)" "the service has the new setting"
server bash -c 'sed -i "s/^bantime = .*/bantime = 1h/" /etc/fail2ban/jail.d/xnurse.local && systemctl restart fail2ban
  rm /etc/ssh/sshd_config.d/10-xnurse.conf && systemctl reload ssh'
expect "password" "$(clear_count; client ssh -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null \
  -o LogLevel=ERROR -o BatchMode=yes -o PubkeyAuthentication=no admin@server true 2>&1 || true)" "without its file sshd offers a password"
expect "fail2ban uses its settings" "$(server $variant/setup.sh 2>&1)" "files that somebody altered or removed are repaired"
expect "172800" "$(server fail2ban-client get sshd bantime)" "and the service reads it again"
expect "(publickey)" "$(clear_count; client ssh -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null \
  -o LogLevel=ERROR -o BatchMode=yes -o PubkeyAuthentication=no admin@server true 2>&1 || true)" "sshd offers no password again"

echo "== rules that are not in use are never confirmed"
new_rules 90
failing systemd-run '*firewall-return*'
expect "could not be armed" "$(server env "$stubbed" $variant/setup.sh 2>&1 || true)" "without a return the rules are not loaded"
heal
failing nft '-f\ */nftables.conf'
expect "were not loaded" "$(server env "$stubbed" $variant/setup.sh 2>&1 || true)" "a failed load ends the setup"
heal
expect "nothing to do" "$(sign_in admin "sudo $variant/setup.sh confirm" || true)" "nothing waits after both failures"
expect "ct count over 100" "$(live)" "the former rules stay in use"

expect "until confirm" "$(server env FIREWALL_RETURN_SECONDS=4 $variant/setup.sh 2>&1)" "new rules load"
sleep 6
expect "ct count over 100" "$(live)" "they return to the confirmed ones"
expect "former ones are back" "$(sign_in admin "sudo $variant/setup.sh confirm" || true)" "a late confirm fails"

expect "until confirm" "$(server $variant/setup.sh 2>&1)" "new rules load again"
sleep 1
expect "exit 1" "$(failing systemctl '*enable\ nftables*'; server systemctl disable nftables 2>/dev/null
  sign_in admin "sudo env $stubbed $variant/setup.sh confirm || echo exit 1")" "confirm fails when the rules cannot load at the next start"
heal
expect "at every start" "$(server $variant/setup.sh 2>&1)" "the next run enables them"
expect "enabled" "$(server systemctl is-enabled nftables)" "the rules load at the next start"

new_rules 80
expect "until confirm" "$(server $variant/setup.sh 2>&1)" "a third set of rules waits"
docker restart -t 20 "$name-server" >/dev/null
started
expect "ct count over 90" "$(live)" "after a restart the confirmed rules are in use"
expect "not the ones that wait" "$(sign_in admin "sudo $variant/setup.sh confirm" || true)" "confirm refuses the rules that a restart removed"
expect "until confirm" "$(server $variant/setup.sh 2>&1)" "the setup loads them again"
sleep 1
expect "rules stay" "$(sign_in admin "sudo $variant/setup.sh confirm")" "and they can be confirmed"
echo "setup drill: every check passed"
