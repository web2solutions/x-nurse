#!/usr/bin/env bash
# 002/NFR-005 (T-031, T-131): the daily database backup, kept 30 days, with a
# tested restore. Runs against the docker-compose Postgres service — Postgres 16,
# the same engine as production (docker-compose.yml header). The production host
# schedules `db-backup.sh backup` once a day; local runs are manual.
#
# Usage:
#   tools/dev/db-backup.sh backup [BACKUP_DIR]   # dump + 30-day retention prune
#   tools/dev/db-backup.sh restore FILE [DB]     # restore into an empty database
#
# Environment: POSTGRES_CONTAINER overrides the auto-detected compose container,
# PGUSER (default xnurse), DB (default xnurse), RETENTION_DAYS (default 30).
# A restore refuses to target the live database. Optional EXPECTED_MIGRATIONS /
# EXPECTED_GROUPS make the restore verification fail (exit 1) when the counts
# differ from the source, so a silent partial restore cannot pass the drill.

set -euo pipefail

cd "$(dirname "$0")/../.."

PGUSER="${PGUSER:-xnurse}"
DB="${DB:-xnurse}"
RETENTION_DAYS="${RETENTION_DAYS:-30}"

container="${POSTGRES_CONTAINER:-}"
if [ -z "$container" ]; then
  container="$(docker compose ps -q postgres 2>/dev/null || true)"
fi
if [ -z "$container" ]; then
  echo "No postgres container found. Start the stack (docker compose up -d postgres)" >&2
  echo "or set POSTGRES_CONTAINER to a running container name." >&2
  exit 1
fi

psql() { docker exec -i "$container" psql -U "$PGUSER" "$@"; }

cmd_backup() {
  local backup_dir="${1:-backups}"
  mkdir -p "$backup_dir"
  local stamp file start end
  stamp="$(date +%Y%m%d-%H%M%S)"
  file="$backup_dir/xnurse-$stamp.dump"
  start="$(date +%s)"
  docker exec "$container" pg_dump -U "$PGUSER" -Fc -d "$DB" > "$file"
  end="$(date +%s)"
  echo "backup: $file ($(du -h "$file" | cut -f1)) in $((end - start))s"
  local pruned
  pruned="$(find "$backup_dir" -name 'xnurse-*.dump' -mtime "+$RETENTION_DAYS" -print -delete)"
  if [ -n "$pruned" ]; then
    echo "pruned (older than $RETENTION_DAYS days):"
    echo "$pruned"
  else
    echo "pruned: none (retention $RETENTION_DAYS days)"
  fi
}

cmd_restore() {
  local file="${1:?usage: db-backup.sh restore FILE [DB]}"
  local target="${2:-xnurse_restore_check}"
  # Identifiers cannot be bind parameters, and the name below is interpolated
  # into DDL run as the postgres superuser. Whitelist it before the guard so a
  # typo or injected SQL (e.g. "x; DROP DATABASE xnurse;--") can never reach
  # the live database — the accident the guard exists to prevent.
  if [[ ! "$target" =~ ^[a-z_][a-z0-9_]*$ ]]; then
    echo "Invalid database name '$target' (expected ^[a-z_][a-z0-9_]*$)." >&2
    exit 2
  fi
  if [ "$target" = "$DB" ]; then
    echo "Refusing to restore into the live database '$DB'." >&2
    exit 1
  fi
  psql -d postgres -c "DROP DATABASE IF EXISTS $target" -c "CREATE DATABASE $target" >/dev/null
  local start end
  start="$(date +%s)"
  docker exec -i "$container" pg_restore -U "$PGUSER" -d "$target" < "$file"
  end="$(date +%s)"
  local meta groups row
  meta="$(psql -d "$target" -tAc "SELECT count(*) FROM \"SequelizeMeta\"")"
  groups="$(psql -d "$target" -tAc "SELECT count(*) FROM groups")"
  row="$(psql -d "$target" -tAc "SELECT id FROM groups ORDER BY id LIMIT 1")"
  echo "restore: $target from $file in $((end - start))s"
  echo "migration status: $meta migrations applied (SequelizeMeta)"
  echo "group-owned rows: $groups (sample id $row)"
  if [ -n "${EXPECTED_MIGRATIONS:-}" ] && [ "$meta" != "$EXPECTED_MIGRATIONS" ]; then
    echo "Migration count mismatch: expected $EXPECTED_MIGRATIONS, got $meta." >&2
    exit 1
  fi
  if [ -n "${EXPECTED_GROUPS:-}" ] && [ "$groups" != "$EXPECTED_GROUPS" ]; then
    echo "Group count mismatch: expected $EXPECTED_GROUPS, got $groups." >&2
    exit 1
  fi
}

case "${1:-backup}" in
  backup) shift; cmd_backup "$@" ;;
  restore) shift; cmd_restore "$@" ;;
  *) echo "usage: db-backup.sh [backup [DIR] | restore FILE [DB]]" >&2; exit 2 ;;
esac
