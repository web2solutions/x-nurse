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
pending="$state/nftables.pending"
returned="$state/nftables.returned"
return_seconds="${FIREWALL_RETURN_SECONDS:-300}"
packages=(
  age ca-certificates certbot curl fail2ban geoip-bin geoip-database git jq nftables nginx openssh-server postfix postgresql-16
  python3-systemd qrencode rclone redis-server sudo unattended-upgrades unzip zstd
)
changes=0

fail() { echo "setup.sh: $1" >&2; exit "${2:-1}"; }
changed() { changes=$((changes + 1)); echo "changed: $1"; }

# Writes a file only when its content, mode, or owner differ.
put() {
  local source="$1" target="$2" mode="${3:-644}" owner="${4:-root:root}"
  if cmp -s "$source" "$target" && [ "$(stat -c '%a %U:%G' "$target")" = "$mode $owner" ]; then return; fi
  install -D -m "$mode" -o "${owner%:*}" -g "${owner#*:}" "$source" "$target"
  changed "$target"
}

# activate NAME FILE... -- COMMAND...: runs the command that makes a service read the files in use.
# Their content and time are recorded only after the command succeeds. So a run that failed there is
# repeated by the next one, and a file that was altered and then repaired is read again.
activate() {
  local name="$1" targets=() print
  shift
  while [ "$1" != -- ]; do targets+=("$1"); shift; done
  shift
  print="$(sha256sum "${targets[@]}"; stat -c '%n %.Y' "${targets[@]}")"
  if [ "$(cat "$state/active-$name" 2>/dev/null)" = "$print" ]; then return; fi
  "$@" || fail "$name did not take its new settings: run setup.sh again"
  echo "$print" > "$state/active-$name"
  changed "$name uses its settings"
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
  # Postfix must not listen on the public address, not even until its own setup.
  echo "postfix postfix/main_mailer_type select Local only" | debconf-set-selections
  apt-get -qq update
  apt-get -qq install -y --no-install-recommends "${missing[@]}" >/dev/null
  changed "packages: ${missing[*]}"
}

create_users() {
  local name
  for name in xnurse-api xnurse-site xnurse-jobs xnurse-backup xnurse-panel xnurse-viewer xnurse-mail; do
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
    put "$work/keys" /home/admin/.ssh/authorized_keys 600 "admin:$(id -gn admin)"
  fi
  # The account has no password, so sudo cannot ask for one: the key is the credential.
  echo 'admin ALL=(ALL:ALL) NOPASSWD: ALL' > "$work/sudoers"
  visudo -cqf "$work/sudoers" || fail "invalid sudo rule"
  put "$work/sudoers" /etc/sudoers.d/90-xnurse-admin 440
}

create_directories() {
  directory /etc/xnurse 755 root:root
  directory /opt/xnurse 755 root:root
  directory /opt/xnurse/bun 755 root:root
  directory /opt/xnurse/pm2 755 root:root
  directory /opt/xnurse/releases 755 root:root
  directory /opt/xnurse/public 755 root:root
  directory /var/lib/xnurse 755 root:root
  directory /var/lib/xnurse/acme 755 root:root
  directory /var/lib/xnurse/backups 700 xnurse-backup:xnurse-backup
  directory /var/lib/xnurse/downloads 700 root:root
  # nginx passes through to the generated pages (039/FR-001). It cannot list what is there.
  directory /var/lib/xnurse-site 711 xnurse-site:xnurse-site
  # The workers of nginx open their logs again after a rotation (040/FR-009).
  directory /var/log/xnurse 750 root:www-data
  directory "$state" 700 root:root
}

install_bun() {
  local new
  new="$(bash "$here/bun.sh" "$here/../..")" || fail "Bun was not installed"
  if [ -n "$new" ]; then changed "$new"; fi
}

# After the first setup only a release changes the Bun in use, together with the version that needs it.
link_first_bun() {
  if [ -x /opt/xnurse/bun/current/bun ]; then return; fi
  link "/opt/xnurse/bun/$(tr -d '\r\n' < "$here/../../.bun-version")" /opt/xnurse/bun/current
}

# GitHub's program, which checks the attestation of a package without a token (T-018). Its line in
# gh.sha256 also chooses the version.
install_gh() {
  local sum name target
  read -r sum name < <(grep "_linux_$(dpkg --print-architecture).tar.gz$" "$here/gh.sha256") || fail "no gh for this machine"
  target="/opt/xnurse/gh/${name%.tar.gz}"
  if [ ! -x "$target/gh" ]; then
    curl --fail --silent --show-error --location --retry 3 --proto '=https' --max-time 300 \
      "https://github.com/cli/cli/releases/download/v$(cut -d _ -f 2 <<< "$name")/$name" -o "$work/gh.tar.gz"
    echo "$sum  $work/gh.tar.gz" | sha256sum --check --status || fail "the checksum of gh does not match"
    tar -C "$work" --no-same-owner -xzf "$work/gh.tar.gz"
    put "$work/${name%.tar.gz}/bin/gh" "$target/gh" 755
  fi
  link "$target" /opt/xnurse/gh/current
}

# The commands of the administrator, and the scripts that they use. They stay outside the releases, so
# that a package cannot change how it is checked.
install_commands() {
  local name
  for name in release release-source instances backup bun settings secret certificate update panel-link; do
    put "$here/$name.sh" "/usr/local/lib/xnurse/$name.sh" 755
  done
  for name in release settings secret certificate update panel-link; do
    link "/usr/local/lib/xnurse/$name.sh" "/usr/local/sbin/xnurse-$name"
  done
}

link() {
  if [ "$(readlink "$2")" = "$1" ]; then return; fi
  ln -sfn "$1" "$2"
  changed "$2"
}

# The process manager stays outside the releases, because PM2 reads its own files while it runs. For
# the same reason another version, or other packages, get a directory of their own.
install_pm2() {
  local version target
  version="$(jq -er .dependencies.pm2 "$here/pm2/package.json")"
  target="/opt/xnurse/pm2/$version-$(sha256sum < "$here/pm2/bun.lock" | cut -c 1-8)"
  install_packages_of "$here/pm2" "$target" "PM2 $version"
  link "$target" /opt/xnurse/pm2/current
}

# install_packages_of SOURCE TARGET WORDS: the packages of one lockfile, which holds the checksum of each.
# No script of a package runs.
install_packages_of() {
  local place
  place="$work/packages-$(basename "$1")"
  if cmp -s "$1/bun.lock" "$2/bun.lock"; then return; fi
  mkdir "$place"
  cp "$1/package.json" "$1/bun.lock" "$place"
  (cd "$place" && HOME="$place" /opt/xnurse/bun/current/bun install --frozen-lockfile --production \
    --ignore-scripts --linker hoisted --backend copyfile --cache-dir "$place/cache" >/dev/null 2>&1) \
    || fail "$3 was not installed"
  rm -rf "$2"
  directory "$2" 755 root:root
  cp -r "$place/node_modules" "$2/"
  chown -R root:root "$2"
  # The lockfile comes last: without it, the next run installs again.
  put "$place/bun.lock" "$2/bun.lock"
  changed "$3"
}

set_system() {
  if [ "$(readlink -f /etc/localtime)" != "$(readlink -f /usr/share/zoneinfo/Etc/UTC)" ]; then
    timedatectl set-timezone Etc/UTC
    changed "clock in UTC"
  fi
  put "$files/sysctl.conf" /etc/sysctl.d/60-xnurse.conf
  activate sysctl /etc/sysctl.d/60-xnurse.conf -- systemctl restart systemd-sysctl
  put "$files/requests-log.conf" /etc/logrotate.d/xnurse
  put "$files/journald.conf" /etc/systemd/journald.conf.d/xnurse.conf
  activate journald /etc/systemd/journald.conf.d/xnurse.conf -- systemctl restart systemd-journald
  put "$files/apt-upgrades.conf" /etc/apt/apt.conf.d/60xnurse-upgrades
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
  put "$files/postgresql.conf" /etc/postgresql/16/main/conf.d/xnurse.conf
  activate postgresql /etc/postgresql/16/main/conf.d/xnurse.conf -- systemctl restart postgresql@16-main
  # The counts of the statements stay outside the database of the product, so its copies do not need them.
  if [ "$(cd / && runuser -u postgres -- psql --no-psqlrc -qtAX -d postgres \
    -c "SELECT count(*) FROM pg_extension WHERE extname = 'pg_stat_statements'")" = 0 ]; then
    (cd / && runuser -u postgres -- psql --no-psqlrc -qX -v ON_ERROR_STOP=1 -d postgres \
      -c 'CREATE EXTENSION pg_stat_statements')
    changed "PostgreSQL counts its statements"
  fi
  set_cache
  # The welcome page of nginx is not part of the product.
  if [ -L /etc/nginx/sites-enabled/default ]; then
    rm -f "$state/active-nginx" /etc/nginx/sites-enabled/default
    changed "nginx without its welcome page"
  fi
  set_nginx
  put "$files/fail2ban-limits.conf" /etc/fail2ban/filter.d/xnurse-limits.conf
  put "$files/fail2ban-panel.conf" /etc/fail2ban/filter.d/xnurse-panel.conf
  put "$files/fail2ban.local" /etc/fail2ban/jail.d/xnurse.local
  activate fail2ban /etc/fail2ban/filter.d/xnurse-{limits,panel}.conf /etc/fail2ban/jail.d/xnurse.local \
    -- systemctl restart fail2ban
  set_mail
  set_product_units
  set_jobs
  set_panel
}

# 039/FR-006: the cache of the public reads. The API answers without it (FR-008), so a restart loses nothing.
set_cache() {
  put "$files/redis.conf" /etc/redis/xnurse.conf
  put "$files/redis-server.conf" /etc/systemd/system/redis-server.service.d/xnurse.conf
  activate redis /etc/redis/xnurse.conf /etc/systemd/system/redis-server.service.d/xnurse.conf \
    -- sh -c 'systemctl daemon-reload && systemctl restart redis-server'
}

# The panel (T-038, 040) stays outside PM2 and outside the releases: it answers while the product is down, and
# no release replaces it. Bun makes one file of each program. Only its page has packages, which stay in it.
set_panel() {
  local name target=/usr/local/lib/xnurse/panel units=() programs=()
  local services=(xnurse-panel-outside xnurse-pg-view xnurse-panel-agent xnurse-panel)
  install_packages_of "$here/panel/client" /opt/xnurse/panel-page "the packages of the panel"
  for name in panel agent outside load-generator client/painel client/criar client/porta; do
    build_panel "$name"
    programs+=("$target/${name##*/}.js")
  done
  # Each screen of the page is a file with a name of its own (040/AC-023.5). The ones of the former version leave.
  for name in "$work/panel"/painel-*.js; do put "$name" "$target/${name##*/}"; done
  for name in "$target"/painel-*.js; do
    if [ ! -e "$name" ] || [ -e "$work/panel/${name##*/}" ]; then continue; fi
    rm -f "$name"
    changed "$name left"
  done
  build_panel_styles
  for name in entrar.html criar.html celular.html conta.html painel.html icone.svg; do put "$here/panel/$name" "$target/$name"; done
  # 040/FR-020: flags are local files, with their license, and never send an address outside.
  if [ -d "$here/panel/flags" ]; then
    for name in "$here/panel/flags/"*; do
      [ -f "$name" ] || continue
      put "$name" "$target/flags/${name##*/}"
    done
  fi
  put "$files/guard.nft" /usr/local/lib/xnurse/guard.nft
  # The agent makes the table again within a minute, and closes again who was closed.
  activate guard /usr/local/lib/xnurse/guard.nft -- sh -c 'nft delete table inet xnurse_guard 2>/dev/null || true'
  # Empty until the owner sends a key (secret.sh).
  for name in linear github; do
    if [ ! -e "/etc/xnurse/$name.key" ]; then
      install -m 600 /dev/null "/etc/xnurse/$name.key"
      changed "/etc/xnurse/$name.key"
    fi
  done
  set_data_tool
  for name in "${services[@]}"; do
    sed "s|/pg-view/VERSION|/pg-view/$(basename "$(readlink /opt/xnurse/pg-view/current)")|" "$files/$name.service" > "$work/$name.service"
    put "$work/$name.service" "/etc/systemd/system/$name.service"
    units+=("/etc/systemd/system/$name.service")
  done
  activate panel-units "${units[@]}" -- systemctl daemon-reload
  for name in "${services[@]}"; do
    if ! systemctl --quiet is-enabled "$name"; then
      systemctl --quiet enable "$name"
      changed "$name starts with the server"
    fi
  done
  activate pg-view /etc/systemd/system/xnurse-pg-view.service /opt/xnurse/pg-view/current/complete -- systemctl restart xnurse-pg-view
  activate panel "${units[@]}" "${programs[@]}" -- systemctl restart xnurse-panel-outside xnurse-panel-agent xnurse-panel
}

# 040/FR-008: the tool of the Data screen. The panel works without it, so a registry that does not answer
# does not stop the setup of the server: the next run tries again.
set_data_tool() {
  local found
  directory /opt/xnurse/pg-view 755 root:root
  if found="$("$here/pg-view.sh" /opt/xnurse/pg-view)"; then
    directory "$found/app/.data" 755 root:root
    link "$found" /opt/xnurse/pg-view/current
  elif [ ! -e /opt/xnurse/pg-view/current/complete ]; then
    fail "pg-view was not brought: run setup.sh again"
  else
    echo "pg-view: the former version stays in use" >&2
  fi
}

# The page and the shared kit (decision 0080), in the places that they have in the repository, over their packages.
copy_page() {
  local kit=packages/ui/src/components/kit
  if [ -d "$work/page" ]; then return; fi
  mkdir -p "$work/page/infra/server/panel" "$work/page/$kit"
  tar -C "$here/panel" --exclude=node_modules --exclude=./dev -cf - . | tar -C "$work/page/infra/server/panel" -xf -
  cp -r "$here/../../$kit/." "$work/page/$kit/"
  cp -r /opt/xnurse/panel-page/node_modules "$work/page/"
}

# 040/FR-023: one file of styles, with only the rules that the page uses. Tailwind has a native part, so it runs from
# its own place: a server may refuse to run a file of /tmp.
build_panel_styles() {
  copy_page
  /opt/xnurse/bun/current/bun "$work/page/infra/server/panel/client/styles.ts" "$work/panel/painel.css" \
    /opt/xnurse/panel-page > "$work/bundle.log" 2>&1 \
    || { cat "$work/bundle.log" >&2; fail "the styles of the panel were not built"; }
  put "$work/panel/painel.css" /usr/local/lib/xnurse/panel/painel.css
}

# build_panel NAME: Bun makes one file of a program of the panel. It writes the paths of the sources there,
# so they are relative: another copy of the repository then makes the same file. The page is built beside
# its packages, and without its comments.
build_panel() {
  local file="${1##*/}.js" source="$1.ts" options=(--minify-syntax --target bun)
  if [[ "$1" == client/* ]]; then
    options=(--production --target browser)
    [ -e "$here/panel/$source" ] || source="$1.tsx"
    copy_page
    (cd "$work/page/infra/server/panel" && /opt/xnurse/bun/current/bun build "$source" "${options[@]}" --splitting \
      --outdir "$work/panel" --entry-naming "$file" --chunk-naming 'painel-[hash].[ext]')
  else
    (cd "$here" && /opt/xnurse/bun/current/bun build "panel/$source" "${options[@]}" --outfile "$work/panel/$file")
  fi > "$work/bundle.log" 2>&1 || { cat "$work/bundle.log" >&2; fail "$1 of the panel was not built"; }
  put "$work/panel/$file" "/usr/local/lib/xnurse/panel/$file"
}

# The files hold the values that the owner chose in the panel (AC-017.9), which nginx-apply puts in them.
# A public name gets its pages once its certificate exists: nginx refuses a file that names none.
# The test of nginx and its reload both answer well when the running program refuses the new files, as with a zone
# that has another key. It says so in its log only, and goes on with the former ones.
reload_nginx() {
  local log=/var/log/nginx/error.log before
  before="$(stat -c %s "$log" 2>/dev/null || echo 0)"
  systemctl reload-or-restart nginx || return 1
  sleep 1
  if tail -c "+$((before + 1))" "$log" 2>/dev/null | grep -F '[emerg]' >&2; then return 1; fi
}

set_nginx() {
  local name targets=(/etc/nginx/nginx.conf) made="$work/nginx"
  build_panel nginx-apply
  for name in "$files"/nginx/*; do put "$name" "/usr/local/lib/xnurse/nginx/${name##*/}"; done
  /opt/xnurse/bun/current/bun /usr/local/lib/xnurse/panel/nginx-apply.js make /usr/local/lib/xnurse/nginx "$made" \
    || fail "the files of nginx were not made"
  for name in proxy server; do
    put "$made/xnurse-$name.conf" "/etc/nginx/snippets/xnurse-$name.conf"
    targets+=("/etc/nginx/snippets/xnurse-$name.conf")
  done
  for name in upstreams limits; do
    put "$made/xnurse-$name.conf" "/etc/nginx/conf.d/xnurse-$name.conf"
    targets+=("/etc/nginx/conf.d/xnurse-$name.conf")
  done
  for name in x-coach.app api.x-coach.app office.x-coach.app painel.x-coach.app; do
    if [ -e "/etc/letsencrypt/live/$name/fullchain.pem" ]; then
      put "$made/$name.conf" "/etc/nginx/sites-enabled/$name.conf"
      targets+=("/etc/nginx/sites-enabled/$name.conf")
    fi
  done
  link /opt/xnurse/current/apps/web/dist /opt/xnurse/public/app
  # fail2ban does not start without the file that it reads.
  [ -e /var/log/xnurse/requests.log ] || install -m 640 -o www-data -g adm /dev/null /var/log/xnurse/requests.log
  [ -e /var/log/nginx/xnurse.log ] || install -m 640 -o www-data -g adm /dev/null /var/log/nginx/xnurse.log
  nginx -tq
  activate nginx "${targets[@]}" -- reload_nginx
}

# 048/FR-005, FR-015 (T-005): the accounts of the domain. They are the directories of the list that
# Postfix reads, which the panel writes again. A removed account stays removed: only a server without
# the list gets the first ones.
set_mailboxes() {
  local root=/var/mail/xnurse domain=x-coach.app box part
  # /var/mail passes its group bit to what is made in it, so the modes name it.
  # Postfix reads the list as its own user, so it passes this directory and sees no mail.
  directory "$root" 2711 xnurse-mail:xnurse-mail
  directory "$root/$domain" 2700 xnurse-mail:xnurse-mail
  if [ -e "$root/virtual" ]; then return; fi
  for box in contato postmaster abuse dmarc eduardo no-reply; do
    directory "$root/$domain/$box" 2700 xnurse-mail:xnurse-mail
    for part in new cur tmp; do directory "$root/$domain/$box/$part" 2700 xnurse-mail:xnurse-mail; done
    printf '%s@%s %s/%s/\n' "$box" "$domain" "$domain" "$box" >> "$work/virtual"
  done
  put "$work/virtual" "$root/virtual"
}

# Without the password of the relay (secret.sh) a message waits in the queue, and then comes back.
set_mail() {
  local certificate=/etc/letsencrypt/live/mail.x-coach.app
  if [ ! -e /etc/postfix/sasl_passwd ]; then
    install -m 600 /dev/null /etc/postfix/sasl_passwd
    postmap /etc/postfix/sasl_passwd
    changed /etc/postfix/sasl_passwd
  fi
  set_mailboxes
  sed -e "s/@UID@/$(id -u xnurse-mail)/" -e "s/@GID@/$(id -g xnurse-mail)/" "$files/postfix.cf" > "$work/main.cf"
  # Senders encrypt once the certificate exists (certificate.sh): run setup.sh again after it.
  if [ -e "$certificate/fullchain.pem" ]; then
    printf 'smtpd_tls_security_level = may\nsmtpd_tls_chain_files = %s/privkey.pem, %s/fullchain.pem\n' \
      "$certificate" "$certificate" >> "$work/main.cf"
  fi
  put "$work/main.cf" /etc/postfix/main.cf
  activate postfix /etc/postfix/main.cf -- systemctl restart postfix
}

set_jobs() {
  local unit timers=() targets=()
  for unit in "$files"/jobs/* "$files"/xnurse-update.* "$files"/xnurse-backup.* "$files"/xnurse-github-keys.* \
    "$files"/xnurse-mail-*; do
    put "$unit" "/etc/systemd/system/${unit##*/}"
    targets+=("/etc/systemd/system/${unit##*/}")
    case "$unit" in *.timer) timers+=("${unit##*/}") ;; esac
  done
  activate jobs "${targets[@]}" -- systemctl daemon-reload
  for unit in "${timers[@]}"; do
    if ! systemctl --quiet is-enabled "$unit" || ! systemctl --quiet is-active "$unit"; then
      systemctl --quiet enable --now "$unit"
      changed "$unit"
    fi
  done
}

# The units start with the first release (T-018). A change of a unit does not restart the product:
# the new values apply at its next start, which the administrator chooses.
set_product_units() {
  put_unit xnurse-api.service
  if ! systemctl --quiet is-enabled xnurse-api; then
    systemctl --quiet enable xnurse-api
    changed "xnurse-api starts with the server"
  fi
  set_site_units
}

put_unit() {
  put "$files/$1" "/etc/systemd/system/$1"
  activate "${1%.service}" "/etc/systemd/system/$1" -- systemctl daemon-reload
}

# The public pages are files, so no program of the site stays up (035/FR-016, decision 0089): a socket starts it.
set_site_units() {
  local unit=/etc/systemd/system/xnurse-site.service stopped="" name
  # A server of before this has PM2 running the site. It ends with the unit that started it, which can
  # still end it well. A site that the owner stopped stays stopped.
  if grep -qs 'bin/pm2' "$unit"; then
    [ "$(systemctl show -p ActiveState --value xnurse-site)" != inactive ] \
      || [ "$(systemctl show -p InactiveEnterTimestampMonotonic --value xnurse-site)" = 0 ] || stopped=1
    systemctl --quiet disable --now xnurse-site || fail "the former site did not stop: systemctl status xnurse-site"
    changed "the site does not stay up any more"
  fi
  for name in xnurse-site.service xnurse-site-proxy.service xnurse-site.socket; do put_unit "$name"; done
  if ! systemctl --quiet is-enabled xnurse-site.socket; then
    systemctl --quiet enable xnurse-site.socket
    changed "xnurse-site.socket starts with the server"
    # Before the first release the condition of the unit leaves it waiting.
    [ -n "$stopped" ] || systemctl start xnurse-site.socket
  fi
}

# A setting that sshd refuses would close the server at its next start, so it goes back.
put_sshd() { # put_sshd NAME SOURCE TARGET
  local target="$3"
  rm -f "$work/former"
  [ ! -e "$target" ] || cp -p "$target" "$work/former"
  put "$2" "$target"
  if ! sshd -t; then
    if [ -e "$work/former" ]; then cp -p "$work/former" "$target"; else rm "$target"; fi
    fail "sshd refuses $2"
  fi
  activate "$1" "$target" -- systemctl try-reload-or-restart ssh
}

live_rules() { nft --stateless --terse list table inet xnurse 2>/dev/null; }

# Whether the rules in use are the ones of a file. The file is loaded in an empty network, so that
# both sides are written by nft itself.
rules_are_live() {
  local expected
  expected="$(unshare --net sh -c 'nft -f "$1" && nft --stateless --terse list table inet xnurse' _ "$1" 2>/dev/null)" \
    || return 1
  [ -n "$expected" ] && [ "$expected" = "$(live_rules)" ]
}

confirmed() { grep -qx 'table inet xnurse' /etc/nftables.conf; }

keep_firewall_at_start() {
  if systemctl --quiet is-enabled nftables; then return; fi
  systemctl --quiet enable nftables
  changed "firewall rules load at every start"
}

forget_pending() {
  systemctl stop xnurse-firewall-return.timer 2>/dev/null || true
  rm -f "$pending"
}

set_firewall() {
  local desired="$files/nftables.conf"
  if systemctl --quiet is-active xnurse-firewall-return.timer; then
    if cmp -s "$desired" "$pending" && rules_are_live "$pending"; then return; fi
    fail "other firewall rules wait for confirm, or for their return"
  fi
  if cmp -s "$desired" /etc/nftables.conf; then
    keep_firewall_at_start
    if ! rules_are_live /etc/nftables.conf; then nft -f /etc/nftables.conf; changed "firewall loaded"; fi
    rm -f "$pending" "$returned"
    return
  fi
  nft --check -f "$desired" || fail "nftables refuses the rules"
  rm -f "$returned"
  install -m 600 "$desired" "$pending"
  # The return is armed first. It loads the confirmed rules, or removes the table when none was.
  systemctl reset-failed xnurse-firewall-return.service 2>/dev/null || true
  if ! systemd-run --quiet --unit=xnurse-firewall-return --on-active="${return_seconds}s" \
    --timer-property=AccuracySec=1s /bin/sh -c "
      mv $pending $returned
      if grep -qx 'table inet xnurse' /etc/nftables.conf; then exec nft -f /etc/nftables.conf; fi
      exec nft delete table inet xnurse"; then
    forget_pending
    fail "the return of the rules could not be armed, so they were not loaded"
  fi
  # nft loads a file whole or not at all, so the former rules are still in use after a failure.
  if ! nft -f "$desired"; then
    forget_pending
    fail "the firewall rules were not loaded"
  fi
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
  link_first_bun
  install_gh
  install_pm2
  install_commands
  set_system
  set_services
  put_sshd sshd "$files/sshd.conf" /etc/ssh/sshd_config.d/10-xnurse.conf
  set_firewall
  echo "setup: $changes changes"
  if [ -e "$pending" ]; then
    echo "next: in a NEW session of admin, run 'sudo $here/setup.sh confirm' within $return_seconds seconds"
  elif [ ! -e /etc/ssh/sshd_config.d/05-xnurse-close-root.conf ]; then
    echo "next: in a session of admin, run 'sudo $here/setup.sh close-root'"
  fi
}

cmd_confirm() {
  local age waited
  admin_session
  if [ ! -e "$pending" ]; then
    [ ! -e "$returned" ] || fail "the new rules were not confirmed in time and the former ones are back: run setup.sh again"
    if ! confirmed || ! rules_are_live /etc/nftables.conf; then fail "no rules wait for confirm: run setup.sh again"; fi
    keep_firewall_at_start
    echo "confirm: nothing to do"
    return
  fi
  # A session older than the rules proves nothing: they accept every open connection.
  waited=$(( $(date +%s) - $(stat -c %Y "$pending") ))
  [ "$age" -lt "$waited" ] || fail "this session is older than the rules: open a new one"
  rules_are_live "$pending" || fail "the rules in use are not the ones that wait for confirm: run setup.sh again"
  systemctl stop xnurse-firewall-return.timer 2>/dev/null || true
  # The return may have run between the check and the stop.
  if [ ! -e "$pending" ] || ! rules_are_live "$pending"; then fail "the former rules came back: run setup.sh again"; fi
  put "$pending" /etc/nftables.conf 755
  keep_firewall_at_start
  rm "$pending"
  echo "confirm: the firewall rules stay"
}

cmd_close_root() {
  local age
  admin_session
  # Rules that wait may still turn out to close the administration port.
  [ ! -e "$pending" ] || fail "confirm the firewall rules first"
  put_sshd close-root "$files/sshd-close-root.conf" /etc/ssh/sshd_config.d/05-xnurse-close-root.conf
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
