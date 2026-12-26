#!/usr/bin/env bash
# 035/FR-007 (T-009), 002/NFR-005: the daily copy of the database, kept outside the server, and
# its restore. The dump is encrypted while it is written: no readable copy reaches the disk, and
# the server holds only the public key, so it cannot open its own copies.
#
# Usage:
#   backup.sh backup                  dump, encrypt, send, and record the success
#   backup.sh status                  fail when the last success is older than MAX_AGE_HOURS
#   backup.sh restore FILE DATABASE   open FILE into a new database, and check it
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
#   KEEP_LOCAL           local copies to keep (default 2)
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

# The roles named by grants and policies are not part of a dump. Only their names are kept: the
# next migration sets their logins and memberships again.
roles_sql() {
  query -c "SELECT format('DO \$r\$ BEGIN CREATE ROLE %I NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END \$r\$;', rolname) FROM pg_roles WHERE rolname LIKE 'app\\_%' OR rolname LIKE 'xnurse%' ORDER BY rolname"
}

counts() {
  query "$@" -c "SELECT 'migrations ' || (SELECT count(*) FROM \"SequelizeMeta\") || ' products ' || (SELECT count(*) FROM products)"
}

partial=""
cleanup() { if [ -n "$partial" ]; then rm -f "$partial".*; fi; }
trap cleanup EXIT

cmd_backup() {
  need BACKUP_DIR AGE_RECIPIENT RCLONE_TARGET PGDATABASE
  local keep="${KEEP_LOCAL:-2}" stamp name found kept=0 file
  positive KEEP_LOCAL "$keep"
  mkdir -p "$BACKUP_DIR"
  exec 9>"$BACKUP_DIR/.lock"
  flock -n 9 || fail "another backup is running" 75

  stamp="$(date -u +%Y%m%dT%H%M%SZ)"
  name="xnurse-$stamp"
  partial="$BACKUP_DIR/.partial-$stamp"

  # What restore needs beside the dump: the names of the roles, and the counts it must find.
  # The braces keep a failure of either query from producing a short, valid file.
  { roles_sql && printf -- '-- expected: %s\n' "$(counts)"; } > "$partial.meta" \
    || fail "the database did not answer"
  found="$(sed -n 's/^-- expected: //p' "$partial.meta")"
  [[ "$found" =~ ^migrations\ [1-9][0-9]*\ products\ [0-9]+$ ]] || fail "the counts could not be read"
  age -r "$AGE_RECIPIENT" -o "$partial.meta.age" "$partial.meta"
  pg_dump -Fc | age -r "$AGE_RECIPIENT" -o "$partial.dump.age"
  [ -s "$partial.dump.age" ] || fail "the dump is empty"

  # The remote copy comes first: a local file never stands for a copy that did not leave.
  rclone copyto --immutable "$partial.meta.age" "$RCLONE_TARGET/$name.meta.age"
  rclone copyto --immutable "$partial.dump.age" "$RCLONE_TARGET/$name.dump.age"
  mv "$partial.meta.age" "$BACKUP_DIR/$name.meta.age"
  mv "$partial.dump.age" "$BACKUP_DIR/$name.dump.age"
  date -u +%s > "$partial.success"
  mv "$partial.success" "$BACKUP_DIR/last-success"

  while IFS= read -r file; do
    kept=$((kept + 1))
    if [ "$kept" -gt "$keep" ]; then rm -f "$file" "${file%.dump.age}.meta.age"; fi
  done < <(find "$BACKUP_DIR" -maxdepth 1 -name 'xnurse-*.dump.age' | sort -r)
  echo "backup: $name sent ($found)"
}

cmd_status() {
  need BACKUP_DIR
  local limit="${MAX_AGE_HOURS:-26}" last age
  positive MAX_AGE_HOURS "$limit"
  last="$(cat "$BACKUP_DIR/last-success" 2>/dev/null || true)"
  [[ "$last" =~ ^[0-9]+$ ]] || fail "no backup was recorded"
  age=$(( $(date -u +%s) - last ))
  [ "$age" -le $((limit * 3600)) ] || fail "the last backup is $((age / 3600)) hours old"
  echo "backup: the last one is $((age / 60)) minutes old"
}

cmd_restore() {
  local file="${1:-}" target="${2:-}" meta expected actual exists
  if [ -z "$file" ] || [ -z "$target" ]; then fail "usage: backup.sh restore FILE DATABASE" 2; fi
  need AGE_IDENTITY_FILE PGDATABASE
  # The name is written in SQL below, so only plain names pass.
  [[ "$target" =~ ^[a-z_][a-z0-9_]{0,62}$ ]] || fail "invalid database name" 2
  [ "$target" != "$PGDATABASE" ] || fail "refusing to restore into the live database"
  meta="${file%.dump.age}.meta.age"
  if [ ! -r "$file" ] || [ ! -r "$meta" ] || [ "$meta" = "$file" ]; then
    fail "FILE must be a .dump.age, beside its .meta.age" 2
  fi
  exists="$(query -d postgres -c "SELECT 1 FROM pg_database WHERE datname = '$target'")"
  [ -z "$exists" ] || fail "the database $target already exists; choose a new name"

  local roles
  roles="$(age -d -i "$AGE_IDENTITY_FILE" "$meta")" || fail "the key does not open this backup"
  expected="$(sed -n 's/^-- expected: //p' <<< "$roles")"
  query -d postgres <<< "$roles" > /dev/null
  query -d postgres -c "CREATE DATABASE $target" > /dev/null
  age -d -i "$AGE_IDENTITY_FILE" "$file" \
    | pg_restore --exit-on-error --no-owner -d "$target"
  actual="$(counts -d "$target")"
  [ "$actual" = "$expected" ] || fail "restored '$actual', but the backup had '$expected'"
  echo "restore: $target is complete ($actual)"
}

case "${1:-}" in
  backup) cmd_backup ;;
  status) cmd_status ;;
  restore) shift; cmd_restore "$@" ;;
  *) fail "usage: backup.sh backup | status | restore FILE DATABASE" 2 ;;
esac
