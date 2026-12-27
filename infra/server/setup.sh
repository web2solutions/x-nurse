#!/usr/bin/env bash
# 035/FR-002, FR-003, NFR-005 (T-004): prepares an Ubuntu 24.04 server. It can run again: a second
# run changes nothing. It holds no secret and no address.
#
# Copy the repository to the server, connect as root with the key chosen at its creation, and run:
#   infra/server/setup.sh               packages, users, limits, and the new firewall rules
# Then open a SECOND session as `admin`, with the same key, and run there:
#   sudo infra/server/setup.sh confirm      keeps the firewall rules
#   sudo infra/server/setup.sh close-root   closes the sign-in of root
#
# Without `confirm` in five minutes the former rules come back, so a mistake in them does not close
# the administration port. `confirm` and `close-root` accept only a session of `admin` over SSH,
# because that session is the proof that the key and the rules work. The first session stays open
# until both are done. The console of the server company is the way in if everything else fails.
#
# An SSH client that offers many keys fails three times before the right one, and fail2ban then
# closes its address for a day. Name the key: ssh -i KEY -o IdentitiesOnly=yes admin@SERVER

set -euo pipefail
umask 022
export LC_ALL=C DEBIAN_FRONTEND=noninteractive

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
files="$here/files"
state=/var/lib/xnurse-setup
return_seconds="${FIREWALL_RETURN_SECONDS:-300}"
packages=(
  age ca-certificates certbot curl fail2ban jq nftables nginx openssh-server postfix postgresql-16
  python3-systemd rclone sudo unattended-upgrades unzip
)
changes=0

fail() { echo "setup.sh: $1" >&2; exit "${2:-1}"; }
changed() { changes=$((changes + 1)); echo "changed: $1"; }

# Writes a file only when its content, mode, or owner differ. Succeeds when it wrote. The callers
# read its result, which turns `set -e` off in here, so a failed write ends the script by itself.
put() {
  local source="$1" target="$2" mode="${3:-644}" owner="${4:-root:root}"
  if cmp -s "$source" "$target" && [ "$(stat -c '%a %U:%G' "$target")" = "$mode $owner" ]; then
    return 1
  fi
  install -D -m "$mode" -o "${owner%:*}" -g "${owner#*:}" "$source" "$target" \
    || fail "$target was not written"
  changed "$target"
}

directory() {
  local target="$1" mode="$2" owner="$3"
  if [ "$(stat -c '%F %a %U:%G' "$target" 2>/dev/null)" = "directory $mode $owner" ]; then return; fi
  install -d -m "$mode" -o "${owner%:*}" -g "${owner#*:}" "$target"
  changed "$target"
}

check_system() {
  [ "$(id -u)" -eq 0 ] || fail "run it as root" 2
  # shellcheck source=/dev/null
  [ "$(. /etc/os-release && echo "$ID $VERSION_ID")" = "ubuntu 24.04" ] || fail "Ubuntu 24.04 only" 2
  [[ "$return_seconds" =~ ^[1-9][0-9]{0,3}$ ]] || fail "invalid FIREWALL_RETURN_SECONDS" 2
}

install_packages() {
  local missing=() name
  for name in "${packages[@]}"; do
    [ "$(dpkg-query -W -f '${db:Status-Status}' "$name" 2>/dev/null)" = installed ] || missing+=("$name")
  done
  [ "${#missing[@]}" -gt 0 ] || return 0
  # Postfix must not listen on the public address, not even until its own setup (T-010).
  echo "postfix postfix/main_mailer_type select Local only" | debconf-set-selections
  apt-get -qq update
  apt-get -qq install -y --no-install-recommends "${missing[@]}" >/dev/null
  changed "packages: ${missing[*]}"
}

create_users() {
  local name
  for name in xnurse-api xnurse-site xnurse-jobs xnurse-backup; do
    if ! id "$name" >/dev/null 2>&1; then
      useradd --system --user-group --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin "$name"
      changed "user $name"
    fi
  done
  if ! id admin >/dev/null 2>&1; then
    if getent group admin >/dev/null; then
      useradd --create-home --shell /bin/bash --gid admin admin
    else
      useradd --create-home --shell /bin/bash --user-group admin
    fi
    changed "user admin"
  fi
  # The key comes from root, where the server company put it. It is copied once, so that a key the
  # owner adds or removes later stays as they left it.
  if [ ! -e /home/admin/.ssh/authorized_keys ]; then
    [ -s /root/.ssh/authorized_keys ] || fail "root has no key to give to admin: add it to /root/.ssh/authorized_keys"
    directory /home/admin/.ssh 700 "admin:$(id -gn admin)"
    # Images that refuse root put a forced command before the key. Only the key itself passes.
    grep -oE '(ssh-(rsa|ed25519)|ecdsa-sha2-[a-z0-9-]+|sk-[a-z0-9@.-]+) [A-Za-z0-9+/=]+.*$' \
      /root/.ssh/authorized_keys > "$work/keys" || fail "root has no key that can be read"
    put "$work/keys" /home/admin/.ssh/authorized_keys 600 "admin:$(id -gn admin)" || true
  fi
  # The account has no password, so sudo cannot ask for one: the key is the credential.
  echo 'admin ALL=(ALL:ALL) NOPASSWD: ALL' > "$work/sudoers"
  visudo -cqf "$work/sudoers" || fail "invalid sudo rule"
  put "$work/sudoers" /etc/sudoers.d/90-xnurse-admin 440 || true
}

create_directories() {
  directory /etc/xnurse 755 root:root
  directory /opt/xnurse 755 root:root
  directory /opt/xnurse/bun 755 root:root
  directory /opt/xnurse/releases 755 root:root
  directory /var/lib/xnurse 755 root:root
  directory /var/lib/xnurse/backups 700 xnurse-backup:xnurse-backup
  directory /var/lib/xnurse/downloads 700 root:root
  directory "$state" 700 root:root
}

install_bun() {
  local version machine name sum target
  version="$(tr -d '\r\n' < "$here/../../.bun-version")"
  [[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || fail "invalid .bun-version"
  target="/opt/xnurse/bun/$version/bun"
  if [ "$("$target" --version 2>/dev/null)" = "$version" ]; then return; fi
  case "$(uname -m)" in
    x86_64) machine=x64 ;;
    aarch64) machine=aarch64 ;;
    *) fail "no Bun for this machine" ;;
  esac
  name="bun-linux-$machine"
  sum="$(awk -v name="bun-v$version/$name.zip" '$2 == name { print $1 }' "$here/bun.sha256")"
  [ -n "$sum" ] || fail "infra/server/bun.sha256 has no checksum of Bun $version"
  curl --fail --silent --show-error --location --retry 3 --proto '=https' \
    "https://github.com/oven-sh/bun/releases/download/bun-v$version/$name.zip" -o "$work/bun.zip"
  echo "$sum  $work/bun.zip" | sha256sum --check --status || fail "the checksum of Bun does not match"
  unzip -q "$work/bun.zip" -d "$work"
  directory "/opt/xnurse/bun/$version" 755 root:root
  put "$work/$name/bun" "$target" 755 || true
  [ "$("$target" --version)" = "$version" ] || fail "Bun does not start"
}

set_system() {
  if [ "$(readlink -f /etc/localtime)" != "$(readlink -f /usr/share/zoneinfo/Etc/UTC)" ]; then
    timedatectl set-timezone Etc/UTC
    changed "clock in UTC"
  fi
  if put "$files/sysctl.conf" /etc/sysctl.d/60-xnurse.conf; then systemctl restart systemd-sysctl; fi
  if put "$files/journald.conf" /etc/systemd/journald.conf.d/xnurse.conf; then
    systemctl restart systemd-journald
  fi
  put "$files/apt-upgrades.conf" /etc/apt/apt.conf.d/60xnurse-upgrades || true
  # A container shares the swap of its host, so the test of this script makes none.
  if ! systemd-detect-virt --quiet --container; then set_swap; fi
}

set_swap() {
  if ! swapon --noheadings --show=NAME | grep -qx /swapfile; then
    # An interrupted run leaves a partial file: it is not in use, so it is made again.
    rm -f /swapfile
    (umask 077 && fallocate -l 2G /swapfile)
    mkswap /swapfile >/dev/null
    swapon /swapfile
    changed "2 GB of swap"
  fi
  if ! grep -q '^/swapfile ' /etc/fstab; then
    echo '/swapfile none swap sw 0 0' >> /etc/fstab
    changed /etc/fstab
  fi
}

set_services() {
  if put "$files/postgresql.conf" /etc/postgresql/16/main/conf.d/xnurse.conf; then
    systemctl restart postgresql@16-main
  fi
  # The welcome page of nginx is not part of the product. The product pages come with T-015.
  if [ -L /etc/nginx/sites-enabled/default ]; then
    rm /etc/nginx/sites-enabled/default
    nginx -tq
    systemctl reload-or-restart nginx
    changed "nginx without its welcome page"
  fi
  if put "$files/fail2ban.local" /etc/fail2ban/jail.d/xnurse.local; then systemctl restart fail2ban; fi
}

# A setting that sshd refuses would close the server at its next start, so it goes back.
put_sshd() {
  local target="$2"
  [ ! -e "$target" ] || cp -p "$target" "$work/former"
  if put "$1" "$target"; then
    if ! sshd -t; then
      if [ -e "$work/former" ]; then cp -p "$work/former" "$target"; else rm "$target"; fi
      fail "sshd refuses $1"
    fi
    systemctl try-reload-or-restart ssh
  fi
}

firewall_loaded() { nft list table inet xnurse >/dev/null 2>&1; }

set_firewall() {
  local desired="$files/nftables.conf"
  if systemctl --quiet is-active xnurse-firewall-return.timer; then
    if cmp -s "$desired" "$state/nftables.pending"; then return; fi
    fail "other firewall rules wait for confirm, or for their return"
  fi
  if cmp -s "$desired" /etc/nftables.conf; then
    rm -f "$state/nftables.pending"
    if ! firewall_loaded; then nft -f /etc/nftables.conf; changed "firewall loaded"; fi
    return
  fi
  nft --check -f "$desired" || fail "nftables refuses the rules"
  install -m 600 "$desired" "$state/nftables.pending"
  # The return is armed first. It loads the confirmed rules, or removes the table when none was.
  systemctl reset-failed xnurse-firewall-return.service 2>/dev/null || true
  systemd-run --quiet --unit=xnurse-firewall-return --on-active="${return_seconds}s" \
    --timer-property=AccuracySec=1s /bin/sh -c "
      rm -f $state/nftables.pending
      if grep -qx 'table inet xnurse' /etc/nftables.conf; then exec nft -f /etc/nftables.conf; fi
      exec nft delete table inet xnurse"
  nft -f "$desired"
  changed "firewall rules, until confirm"
}

# The age in seconds of the SSH session that called this script through sudo.
session_age() {
  local pid=$$ name
  while [ "$pid" -gt 1 ]; do
    name="$(ps -o comm= -p "$pid")"
    case "$name" in sshd*) ps -o etimes= -p "$pid" | tr -d ' '; return ;; esac
    pid="$(ps -o ppid= -p "$pid" | tr -d ' ')"
  done
  return 1
}

admin_session() {
  [ "${SUDO_USER:-}" = admin ] || fail "run it with sudo, in a session of admin" 2
  age="$(session_age)" || fail "run it in an SSH session of admin" 2
}

cmd_apply() {
  install_packages
  create_users
  create_directories
  install_bun
  set_system
  set_services
  put_sshd "$files/sshd.conf" /etc/ssh/sshd_config.d/10-xnurse.conf
  set_firewall
  echo "setup: $changes changes"
  if [ -e "$state/nftables.pending" ]; then
    echo "next: in a NEW session of admin, run 'sudo $here/setup.sh confirm' within $return_seconds seconds"
  elif [ ! -e /etc/ssh/sshd_config.d/05-xnurse-close-root.conf ]; then
    echo "next: in a session of admin, run 'sudo $here/setup.sh close-root'"
  fi
}

cmd_confirm() {
  local pending="$state/nftables.pending" age waited
  admin_session
  if [ ! -e "$pending" ]; then
    grep -qx 'table inet xnurse' /etc/nftables.conf || fail "no rules wait for confirm: run setup.sh again"
    echo "confirm: nothing to do"
    return
  fi
  # A session older than the rules proves nothing: they accept every open connection.
  waited=$(( $(date +%s) - $(stat -c %Y "$pending") ))
  [ "$age" -lt "$waited" ] || fail "this session is older than the rules: open a new one"
  systemctl stop xnurse-firewall-return.timer 2>/dev/null || true
  if [ ! -e "$pending" ] || ! firewall_loaded; then fail "the former rules came back: run setup.sh again"; fi
  put "$pending" /etc/nftables.conf 755 || true
  systemctl --quiet enable nftables
  rm "$pending"
  echo "confirm: the firewall rules stay"
}

cmd_close_root() {
  local age
  admin_session
  put_sshd "$files/sshd-close-root.conf" /etc/ssh/sshd_config.d/05-xnurse-close-root.conf
  echo "close-root: only admin signs in"
}

check_system
exec 9>/run/xnurse-setup.lock
flock -n 9 || fail "another setup is running" 75
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

case "${1:-apply}" in
  apply) cmd_apply ;;
  confirm) cmd_confirm ;;
  close-root) cmd_close_root ;;
  *) fail "usage: setup.sh [apply | confirm | close-root]" 2 ;;
esac
