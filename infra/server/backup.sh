#!/usr/bin/env bash
# 035/FR-007 (T-009), 002/NFR-005: the daily copy of the database, kept outside the server, and
# its restore. The dump is encrypted while it is written: no readable copy reaches the disk, and
# the server holds only the public key, so it cannot open its own copies.
#
# Usage:
#   backup.sh backup                  dump, encrypt, send, and record the success
#   backup.sh status                  fail when the last success is older than MAX_AGE_HOURS
#   backup.sh restore FILE DATABASE   open FILE into a new database, and check it
#   backup.sh mail                    048/FR-023: the received mail, encrypted and sent the same way
#   backup.sh mail-restore FILE DIRECTORY   open a mail copy into a new directory
#
# Connection: the PG* variables of libpq (PGHOST, PGUSER, PGPASSWORD or PGPASSFILE, PGDATABASE),
# never an argument, because arguments are visible to every user of the machine.
#   backup    a role with LOGIN, BYPASSRLS, and pg_read_all_data. The owner of the tables is not
#             enough: they force row-level security, and pg_dump then refuses to run.
#   restore   a superuser of the target server. PGDATABASE is the live database it protects.
#
# Settings:
#   BACKUP_DIR           local copies and the record of the last success
#   AGE_RECIPIENT        public key, for backup
#   AGE_IDENTITY_FILE    private key, for restore; never on the product server
#   RCLONE_TARGET        remote directory, such as "offsite:bucket/daily". Its credentials come
#                        from the RCLONE_CONFIG_* variables. The bucket applies the 30 days.
#                        "none" keeps the copy on the server only, for the copy before a migration
#                        while the storage does not exist. It never counts as a success of `status`.
#   KEEP_LOCAL           local copies to keep (default 7)
#   MAX_AGE_HOURS        limit of `status` (default 26)

set -euo pipefail
umask 077

fail() { echo "backup.sh: $1" >&2; exit "${2:-1}"; }

need() {
  local name
  for name in "$@"; do
    [ -n "${!name:-}" ] || fail "$name is required" 2
  done
}

positive() {
  [[ "$2" =~ ^[1-9][0-9]{0,4}$ ]] || fail "$1 must be a positive number" 2
}

query() { psql --no-psqlrc -v ON_ERROR_STOP=1 -qtAX "$@"; }

# The roles this database depends on: owners, roles named by grants and policies, and every role
# joined to them by a membership. A dump holds none of them. The output is SQL that creates them
# without a login or a password, never as a superuser, and with the same memberships. The text is
# the same for the same roles, so `restore` also uses it to compare the result with the source.
roles_query="
WITH RECURSIVE named AS (
  SELECT datdba AS id FROM pg_database WHERE datname = current_database()
  UNION SELECT relowner FROM pg_class WHERE relnamespace::regnamespace::text !~ '^(pg_|information_schema)'
  UNION SELECT proowner FROM pg_proc WHERE pronamespace::regnamespace::text !~ '^(pg_|information_schema)'
  UNION SELECT refobjid FROM pg_shdepend WHERE refclassid = 'pg_authid'::regclass
    AND dbid = (SELECT oid FROM pg_database WHERE datname = current_database())
), linked AS (
  SELECT id FROM named
  UNION SELECT CASE WHEN m.roleid = l.id THEN m.member ELSE m.roleid END
    FROM linked l JOIN pg_auth_members m ON l.id IN (m.roleid, m.member)
    JOIN pg_roles g ON g.oid = m.roleid AND g.rolname !~ '^pg_'
), kept AS (
  SELECT r.* FROM pg_roles r WHERE r.oid IN (SELECT id FROM linked) AND r.rolname !~ '^pg_'
)
SELECT line FROM (
  SELECT 1 AS part, rolname::text AS name, format(
    'DO \$r\$ BEGIN CREATE ROLE %I NOLOGIN NOSUPERUSER %s %s %s; EXCEPTION WHEN duplicate_object THEN NULL; END \$r\$;',
    rolname, CASE WHEN rolinherit THEN 'INHERIT' ELSE 'NOINHERIT' END,
    CASE WHEN rolcreaterole THEN 'CREATEROLE' ELSE 'NOCREATEROLE' END,
    CASE WHEN rolbypassrls THEN 'BYPASSRLS' ELSE 'NOBYPASSRLS' END) AS line
  FROM kept
  UNION ALL
  SELECT 2, g.rolname || ' ' || k.rolname, format(
    'GRANT %I TO %I WITH ADMIN %s, INHERIT %s, SET %s;', g.rolname, k.rolname,
    upper(bool_or(m.admin_option)::text), upper(bool_or(m.inherit_option)::text),
    upper(bool_or(m.set_option)::text))
  FROM pg_auth_members m JOIN kept k ON k.oid = m.member JOIN pg_roles g ON g.oid = m.roleid
  GROUP BY g.rolname, k.rolname
) lines ORDER BY part, name"

counts_query="SELECT 'migrations ' || (SELECT count(*) FROM \"SequelizeMeta\") || ' products ' || (SELECT count(*) FROM products)"

partial=""
recording=""
failure="last-failure"
session=""
cleanup() {
  local code=$?
  if [ -n "$session" ]; then kill "$session" 2>/dev/null || true; fi
  if [ -n "$partial" ]; then rm -f "$partial".*; fi
  # An attempt that failed stays visible until one succeeds, however fresh the last copy is.
  if [ -n "$recording" ] && [ "$code" -ne 0 ]; then date -u +%s > "$BACKUP_DIR/$failure" || true; fi
}
trap cleanup EXIT
# A signal ends the shell with code 0 in `cleanup`, and the failed attempt would not be recorded. A session
# that ends while it is written to sends one (PIPE).
trap 'exit 1' HUP INT TERM PIPE

# One session holds the snapshot from which the roles and counts are read and the dump is made, so
# a write in the middle cannot make them differ. Its output is accepted only up to the last line,
# and only when the session ends well: any query that fails stops it before that.
open_snapshot() {
  mkfifo "$partial.sql"
  query < "$partial.sql" > "$partial.meta" &
  session=$!
  exec 8> "$partial.sql"
  printf '%s;\n' \
    "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY" \
    "SELECT '-- snapshot: ' || pg_export_snapshot()" \
    "SELECT '-- owner: ' || pg_get_userbyid(datdba) FROM pg_database WHERE datname = current_database()" \
    "$roles_query" \
    "SELECT '-- expected: ' || ($counts_query)" \
    "SELECT '-- end'" >&8 || fail "the database did not answer"
  local waited=0
  until grep -qx -- '-- end' "$partial.meta"; do
    kill -0 "$session" 2>/dev/null || fail "the roles and counts could not be read"
    waited=$((waited + 1))
    [ "$waited" -le 300 ] || fail "the database did not answer in a minute"
    sleep 0.2
  done
}

close_snapshot() {
  exec 8>&-
  local ended=0
  wait "$session" || ended=$?
  session=""
  [ "$ended" -eq 0 ] || fail "the snapshot session failed"
}

meta_value() { sed -n "s/^-- $1: //p"; }

plain_name='^[a-z_][a-z0-9_]{0,62}$'

cmd_backup() {
  need BACKUP_DIR
  mkdir -p "$BACKUP_DIR"
  exec 9>"$BACKUP_DIR/.lock"
  flock -n 9 || fail "another backup is running" 75
  recording=yes
  need AGE_RECIPIENT RCLONE_TARGET PGDATABASE
  local keep="${KEEP_LOCAL:-7}" stamp name found kept=0 file
  positive KEEP_LOCAL "$keep"

  stamp="$(date -u +%Y%m%dT%H%M%SZ)"
  name="xnurse-$stamp"
  partial="$BACKUP_DIR/.partial-$stamp"

  open_snapshot
  found="$(meta_value expected < "$partial.meta")"
  [[ "$found" =~ ^migrations\ [1-9][0-9]*\ products\ [0-9]+$ ]] || fail "the counts could not be read"
  [[ "$(meta_value owner < "$partial.meta")" =~ $plain_name ]] || fail "the owner could not be read"
  pg_dump -Fc --snapshot="$(meta_value snapshot < "$partial.meta")" \
    | age -r "$AGE_RECIPIENT" -o "$partial.dump.age"
  close_snapshot
  [ -s "$partial.dump.age" ] || fail "the dump is empty"
  age -r "$AGE_RECIPIENT" -o "$partial.meta.age" "$partial.meta"

  # The remote copy comes first: a local file never stands for a copy that did not leave.
  if [ "$RCLONE_TARGET" != none ]; then
    rclone copyto --immutable "$partial.meta.age" "$RCLONE_TARGET/$name.meta.age"
    rclone copyto --immutable "$partial.dump.age" "$RCLONE_TARGET/$name.dump.age"
  fi
  mv "$partial.meta.age" "$BACKUP_DIR/$name.meta.age"
  mv "$partial.dump.age" "$BACKUP_DIR/$name.dump.age"
  if [ "$RCLONE_TARGET" != none ]; then
    date -u +%s > "$partial.success"
    mv "$partial.success" "$BACKUP_DIR/last-success"
    rm -f "$BACKUP_DIR/last-failure"
  fi

  while IFS= read -r file; do
    kept=$((kept + 1))
    if [ "$kept" -gt "$keep" ]; then rm -f "$file" "${file%.dump.age}.meta.age"; fi
  done < <(find "$BACKUP_DIR" -maxdepth 1 -name 'xnurse-*.dump.age' | sort -r)
  if [ "$RCLONE_TARGET" = none ]; then echo "backup: $name kept on this server only ($found)"; return; fi
  echo "backup: $name sent ($found)"
}

# The mail has its own lock and records, so a copy of the database never stands for one of the mail.
cmd_mail() {
  need BACKUP_DIR
  mkdir -p "$BACKUP_DIR"
  exec 9>"$BACKUP_DIR/.mail-lock"
  flock -n 9 || fail "another mail backup is running" 75
  recording=yes failure="mail-last-failure"
  need AGE_RECIPIENT RCLONE_TARGET
  local source="${MAIL_DIR:-/var/mail/xnurse}" keep="${KEEP_LOCAL:-7}" stamp name kept=0 file
  positive KEEP_LOCAL "$keep"
  [ -d "$source" ] || fail "there is no mail to copy" 2
  stamp="$(date -u +%Y%m%dT%H%M%SZ)"
  name="xnurse-mail-$stamp"
  partial="$BACKUP_DIR/.partial-mail-$stamp"
  # A message that is filed or removed while the copy is made ends tar with 1: the copy is good.
  { tar -C "$source" --warning=no-file-removed --warning=no-file-changed -cf - . || [ $? -eq 1 ]; } \
    | age -r "$AGE_RECIPIENT" -o "$partial.tar.age"
  if [ "$RCLONE_TARGET" != none ]; then rclone copyto --immutable "$partial.tar.age" "$RCLONE_TARGET/$name.tar.age"; fi
  mv "$partial.tar.age" "$BACKUP_DIR/$name.tar.age"
  if [ "$RCLONE_TARGET" != none ]; then
    date -u +%s > "$partial.success"
    mv "$partial.success" "$BACKUP_DIR/mail-last-success"
    rm -f "$BACKUP_DIR/mail-last-failure"
  fi
  while IFS= read -r file; do
    kept=$((kept + 1))
    if [ "$kept" -gt "$keep" ]; then rm -f "$file"; fi
  done < <(find "$BACKUP_DIR" -maxdepth 1 -name 'xnurse-mail-*.tar.age' | sort -r)
  if [ "$RCLONE_TARGET" = none ]; then echo "backup: $name kept on this server only"; return; fi
  echo "backup: $name sent"
}

cmd_mail_restore() {
  local file="${1:-}" target="${2:-}"
  if [ -z "$file" ] || [ -z "$target" ]; then fail "usage: backup.sh mail-restore FILE DIRECTORY" 2; fi
  need AGE_IDENTITY_FILE
  [ -r "$file" ] || fail "FILE cannot be read" 2
  [ ! -e "$target" ] || fail "$target already exists; choose a new name"
  mkdir -m 700 "$target"
  age -d -i "$AGE_IDENTITY_FILE" "$file" | tar -C "$target" --no-same-owner -xf - \
    || fail "the restore stopped; $target is incomplete"
  echo "restore: the mail is in $target"
}

cmd_status() {
  need BACKUP_DIR
  local limit="${MAX_AGE_HOURS:-26}" last age
  positive MAX_AGE_HOURS "$limit"
  [ ! -e "$BACKUP_DIR/last-failure" ] || fail "the last attempt failed"
  last="$(cat "$BACKUP_DIR/last-success" 2>/dev/null || true)"
  [[ "$last" =~ ^[0-9]+$ ]] || fail "no backup was recorded"
  age=$(( $(date -u +%s) - last ))
  [ "$age" -le $((limit * 3600)) ] || fail "the last backup is $((age / 3600)) hours old"
  echo "backup: the last one is $((age / 60)) minutes old"
}

cmd_restore() {
  local file="${1:-}" target="${2:-}" meta exists content owner roles expected actual
  if [ -z "$file" ] || [ -z "$target" ]; then fail "usage: backup.sh restore FILE DATABASE" 2; fi
  need AGE_IDENTITY_FILE PGDATABASE
  # The name is written in SQL below, so only plain names pass.
  [[ "$target" =~ $plain_name ]] || fail "invalid database name" 2
  [ "$target" != "$PGDATABASE" ] || fail "refusing to restore into the live database"
  meta="${file%.dump.age}.meta.age"
  if [ ! -r "$file" ] || [ ! -r "$meta" ] || [ "$meta" = "$file" ]; then
    fail "FILE must be a .dump.age, beside its .meta.age" 2
  fi
  exists="$(query -d postgres -c "SELECT 1 FROM pg_database WHERE datname = '$target'")"
  [ -z "$exists" ] || fail "the database $target already exists; choose a new name"

  content="$(age -d -i "$AGE_IDENTITY_FILE" "$meta")" || fail "the key does not open this backup"
  grep -qx -- '-- end' <<< "$content" || fail "the .meta.age file is incomplete"
  expected="$(meta_value expected <<< "$content")"
  owner="$(meta_value owner <<< "$content")"
  [[ "$owner" =~ $plain_name ]] || fail "the backup names no owner"
  roles="$(grep -v '^-- ' <<< "$content")"
  query -d postgres --single-transaction <<< "$roles" > /dev/null
  query -d postgres -c "CREATE DATABASE $target OWNER $owner" > /dev/null
  # The owners come from the dump. Without them, functions that run as their owner would run as
  # the superuser who restores.
  age -d -i "$AGE_IDENTITY_FILE" "$file" | pg_restore --exit-on-error -d "$target" \
    || fail "the restore stopped; $target is incomplete"
  actual="$(query -d "$target" -c "$counts_query")"
  [ "$actual" = "$expected" ] || fail "restored '$actual', but the backup had '$expected'"
  actual="$(query -d "$target" -c "$roles_query")"
  [ "$actual" = "$roles" ] || fail "the owners or roles of $target differ from the backup"
  echo "restore: $target is complete ($expected). Run db:migrate to give the API its login back"
}

case "${1:-}" in
  backup) cmd_backup ;;
  status) cmd_status ;;
  restore) shift; cmd_restore "$@" ;;
  mail) cmd_mail ;;
  mail-restore) shift; cmd_mail_restore "$@" ;;
  *) fail "usage: backup.sh backup | status | restore FILE DATABASE | mail | mail-restore FILE DIRECTORY" 2 ;;
esac
