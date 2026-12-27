#!/usr/bin/env bash
# 035/AC-002.1, AC-003.1, AC-003.2 (T-004): runs infra/server/setup.sh in a disposable Ubuntu 24.04
# with systemd, from an SSH client in another container. Needs Docker. It removes what it creates.
# Usage: infra/server/test/setup-drill.sh
set -euo pipefail

root="$(cd "$(dirname "$0")/../../.." && pwd -P)"
name="xnurse-setup-drill-$$"
image=xnurse-setup-drill
subnet6="fd35:$(printf '%x' $(($$ % 65535))):1::"

cleanup() {
  docker rm -f "$name-server" "$name-client" >/dev/null 2>&1 || true
  docker network rm "$name" >/dev/null 2>&1 || true
}
trap cleanup EXIT

server() { docker exec "$name-server" "$@"; }
client() { docker exec "$name-client" "$@"; }
pass() { echo "ok: $1"; }
fail() { echo "FAILED: $1" >&2; exit 1; }
expect() { # expect TEXT OUTPUT MESSAGE
  case "$2" in *"$1"*) pass "$3" ;; *) printf '%s\n' "$2" >&2; fail "$3" ;; esac
}
setup() { server env "FIREWALL_RETURN_SECONDS=${1:-300}" /repo/infra/server/setup.sh 2>&1; }
# The rules admit six new sessions a minute from one address. The drill needs more, so it clears
# the count before each one, except where it tests that limit.
clear_count() {
  server nft 'flush set inet xnurse ssh4; flush set inet xnurse ssh6' 2>/dev/null || true
}
sign_in() { # sign_in USER COMMAND [ADDRESS]
  clear_count
  client ssh -i /root/key -o IdentitiesOnly=yes -o StrictHostKeyChecking=no \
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
    for unit in ssh nginx postgresql@16-main postfix fail2ban systemd-journald; do
      systemctl show -p ActiveEnterTimestampMonotonic,ActiveState "$unit"
    done'
}

started() {
  server bash -c 'until systemctl is-system-running 2>/dev/null | grep -qE "running|degraded"; do sleep 0.5; done'
}

docker build -q -t "$image" "$root/infra/server/test" >/dev/null
docker network create --ipv6 --subnet "$subnet6/64" "$name" >/dev/null
# systemd needs a cgroup it can write, and mounts. The network rules stay in the container's own
# network. No --privileged: it would let the drill change the memory settings of the host.
docker run -d --name "$name-server" --network "$name" --network-alias server --cgroupns private \
  --security-opt writable-cgroups=true --security-opt apparmor=unconfined \
  --cap-add SYS_ADMIN --cap-add NET_ADMIN --cap-add SYS_RESOURCE \
  --tmpfs /run --tmpfs /tmp --tmpfs /run/lock \
  -v "$root/infra:/repo/infra:ro" -v "$root/.bun-version:/repo/.bun-version:ro" "$image" >/dev/null
docker run -d --name "$name-client" --network "$name" "$image" sleep infinity >/dev/null

server shellcheck -S warning /repo/infra/server/setup.sh /repo/infra/server/backup.sh /repo/infra/server/test/setup-drill.sh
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
  -o UserKnownHostsFile=/dev/null admin@server "sleep 6; sudo /repo/infra/server/setup.sh confirm" > /tmp/old 2>&1' &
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
expect "$(cat "$root/.bun-version")" "$(server bash -c '/opt/xnurse/bun/*/bun --version')" "Bun of .bun-version"
expect "localhost|1GB|40|8MB" "$(server bash -c "cd / && sudo -u postgres psql -qtAX -F '|' -c \"select current_setting('listen_addresses'), current_setting('shared_buffers'), current_setting('max_connections'), current_setting('work_mem')\"")" "PostgreSQL has its limits"
expect "loopback-only" "$(server postconf -h inet_interfaces)" "Postfix listens on the machine only"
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

echo "== failures"
server bash -c 'cp -r /repo /tmp/broken && rm -rf /opt/xnurse/bun/* && sed -i "s/^./f/;s/^f./00/" /tmp/broken/infra/server/bun.sha256'
expect "checksum of Bun does not match" "$(server bash /tmp/broken/infra/server/setup.sh 2>&1 || true)" "a wrong Bun is refused"
[ -z "$(server ls /opt/xnurse/bun)" ] || fail "a wrong Bun is not installed"
server bash -c 'cp /repo/infra/server/bun.sha256 /tmp/broken/infra/server/ && echo "Nonsense yes" >> /tmp/broken/infra/server/files/sshd.conf'
expect "sshd refuses" "$(server bash /tmp/broken/infra/server/setup.sh 2>&1 || true)" "a wrong sshd setting is refused"
server sshd -t && server cmp /repo/infra/server/files/sshd.conf /etc/ssh/sshd_config.d/10-xnurse.conf
pass "the former sshd setting stays"
expect "setup: 0 changes" "$(setup)" "the setup is complete again"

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
