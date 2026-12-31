#!/usr/bin/env bash
# 035/FR-004, FR-009, NFR-004 (T-010, T-016): creates the database, its roles, and the settings of the
# product on the server. Every secret is made here and stays here: nothing is printed. A second run
# changes nothing, because a value that exists is never replaced.
#
#   sudo SECURITY_MAIL_TO=ADDRESS xnurse-settings        the address is asked only by the first run
#   sudo SECURITY_MAIL_TO=ADDRESS DEMO=yes xnurse-settings   the seed also creates the demo data
#   sudo xnurse-settings demo-password                   shows the password of the demo accounts
#   sudo xnurse-settings demo-off                        later releases create no demo account again
#   sudo xnurse-settings release-key  < KEY.pub          the key that signs the packages (035/FR-018)
#   sudo xnurse-settings github-token < TOKEN            reads a private repository; never an argument

set -euo pipefail
umask 077
export LC_ALL=C

etc=/etc/xnurse
fail() { echo "settings.sh: $1" >&2; exit "${2:-1}"; }
[ "$(id -u)" -eq 0 ] || fail "run it with sudo" 2
# shellcheck source=infra/server/release-source.sh
. "$(dirname "$(readlink -f "$0")")/release-source.sh"

value() { # value FILE NAME
  [ ! -e "$etc/$1" ] || sed -n "s/^$2=//p" "$etc/$1" | tail -n 1
}

# keep FILE NAME VALUE: adds the setting when the file does not have it.
keep() {
  [ -z "$(value "$1" "$2")" ] || return 0
  [[ "$3" != *$'\n'* ]] || fail "$2 has more than one line" 2
  printf '%s=%s\n' "$2" "$3" >> "$etc/$1"
  echo "set: $1 $2"
}

# The one that exists, or a new one.
secret() { # secret FILE NAME FORMAT
  local found
  found="$(value "$1" "$2")"
  if [ -n "$found" ]; then echo "$found"; else openssl rand "-$3" 32; fi
}

file() { # file NAME MODE GROUP
  [ -e "$etc/$1" ] || install -m "$2" -o root -g "$3" /dev/null "$etc/$1"
  chmod "$2" "$etc/$1"
  chown "root:$3" "$etc/$1"
}

sql() { (cd / && runuser -u postgres -- psql --no-psqlrc -qtAX -v ON_ERROR_STOP=1); }

# The password reaches psql by its input, because every user can read the arguments of a process. It is
# set again at each run, so that a run that stopped between the role and the file is repaired.
create_database() { # create_database OWNER_PASSWORD BACKUP_PASSWORD
  sql >/dev/null <<< "
    SET client_min_messages = warning;
    SELECT 'CREATE ROLE xnurse_owner' WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'xnurse_owner')
    \gexec
    SET log_statement = 'none';
    ALTER ROLE xnurse_owner LOGIN CREATEROLE BYPASSRLS PASSWORD '$1';
    SELECT 'CREATE ROLE xnurse_backup' WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'xnurse_backup')
    \gexec
    ALTER ROLE xnurse_backup LOGIN BYPASSRLS PASSWORD '$2';
    GRANT pg_read_all_data TO xnurse_backup;
    SELECT 'CREATE DATABASE xnurse OWNER xnurse_owner'
      WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'xnurse')
    \gexec
" || fail "the database was not prepared"
}

make_settings() {
  local mail owner api refresh job health backup
  mail="$(value api.env SECURITY_MAIL_TO)"
  mail="${mail:-${SECURITY_MAIL_TO:-}}"
  [[ "$mail" =~ ^[^[:space:]@]+@[^[:space:]@]+\.[a-z]+$ ]] || fail "SECURITY_MAIL_TO needs the address of the owner" 2
  file api.env 640 xnurse-api
  file site.env 640 xnurse-site
  file migrate.env 600 root
  file jobs.curl 640 xnurse-jobs

  owner="$(value migrate.env MIGRATION_DATABASE_URL | sed -nE 's#^postgres://xnurse_owner:([a-f0-9]+)@.*#\1#p')"
  api="$(value migrate.env DATABASE_URL | sed -nE 's#^postgres://xnurse_api:([a-f0-9]+)@.*#\1#p')"
  owner="${owner:-$(openssl rand -hex 32)}"
  api="${api:-$(openssl rand -hex 32)}"
  keep migrate.env APP_ENV production
  keep migrate.env MIGRATION_DATABASE_URL "postgres://xnurse_owner:$owner@127.0.0.1:5432/xnurse"
  # The migrations create the role of the API with this password.
  keep migrate.env DATABASE_URL "postgres://xnurse_api:$api@127.0.0.1:5432/xnurse"
  file backup.env 640 xnurse-backup
  backup="$(value backup.env PGPASSWORD)"
  backup="${backup:-$(openssl rand -hex 32)}"
  # The copy before each migration. Its key is here only until the owner's key and storage exist (T-022):
  # then AGE_RECIPIENT and RCLONE_TARGET change, and backup.key goes away.
  if [ -z "$(value backup.env AGE_RECIPIENT)" ]; then
    [ -s "$etc/backup.key" ] || age-keygen -o "$etc/backup.key" 2>/dev/null
    keep backup.env AGE_RECIPIENT "$(age-keygen -y "$etc/backup.key")"
  fi
  keep backup.env RCLONE_TARGET none
  keep backup.env BACKUP_DIR /var/lib/xnurse/backups
  keep backup.env PGHOST 127.0.0.1
  keep backup.env PGUSER xnurse_backup
  keep backup.env PGDATABASE xnurse
  keep backup.env PGPASSWORD "$backup"
  create_database "$owner" "$backup"

  health="$(value api.env HEALTH_FIELD_KEYS)"
  health="${health:-k1:$(openssl rand -base64 32)}"
  refresh="$(secret api.env SITE_REFRESH_SECRET hex)"
  job="$(secret api.env JOB_SECRET hex)"
  keep api.env APP_ENV production
  keep api.env DATABASE_URL "postgres://xnurse_api:$api@127.0.0.1:5432/xnurse"
  keep api.env ACCESS_TOKEN_SECRET "$(openssl rand -hex 32)"
  keep api.env OPERATOR_SECRET_KEY "$(openssl rand -base64 32)"
  keep api.env HEALTH_FIELD_KEYS "$health"
  keep api.env JOB_SECRET "$job"
  keep api.env SITE_REFRESH_SECRET "$refresh"
  keep api.env SITE_URL https://x-coach.app
  keep api.env SITE_INTERNAL_URL http://127.0.0.1:3100
  keep api.env APP_ORIGIN https://x-coach.app
  keep api.env BACKOFFICE_ORIGIN https://office.x-coach.app
  keep api.env ALLOWED_ORIGINS https://x-coach.app,https://office.x-coach.app
  keep api.env CLIENT_ADDRESS_HEADER x-real-ip
  keep api.env PUBLIC_NAME_GUARD_FILE "$etc/public-name-guard"
  keep api.env SMTP_HOST 127.0.0.1
  keep api.env SMTP_PORT 25
  keep api.env MAIL_FROM no-reply@x-coach.app
  keep api.env SECURITY_MAIL_TO "$mail"
  keep api.env REDIS_URL redis+unix:///run/redis/redis-server.sock
  keep site.env APP_ENV production
  keep site.env API_ORIGIN http://127.0.0.1:8788
  keep site.env SITE_REFRESH_SECRET "$refresh"
  [ -s "$etc/jobs.curl" ] || printf 'header = "authorization: Bearer %s"\n' "$job" > "$etc/jobs.curl"

  # The demo data is sealed with the key that the API opens it with.
  if [ "${DEMO:-}" = yes ]; then
    keep migrate.env HEALTH_FIELD_KEYS "$health"
    keep migrate.env DEMO_PASSWORD "$(openssl rand -hex 16)"
  fi
  echo "settings: ready"
}

case "${1:-make}" in
  make) make_settings ;;
  demo-password) value migrate.env DEMO_PASSWORD ;;
  demo-off) sed -i '/^DEMO_PASSWORD=/d; /^HEALTH_FIELD_KEYS=/d' "$etc/migrate.env"; echo "demo: off" ;;
  release-key) keep_signers ;;
  github-token) keep_token ;;
  *) fail "usage: settings.sh [make | demo-password | demo-off | release-key | github-token]" 2 ;;
esac
