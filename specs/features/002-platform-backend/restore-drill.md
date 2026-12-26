# Restore drill

Spec 002 NFR-005: a daily database backup is kept 30 days, and a restore has to be tested.

## Procedure

1. Take the daily backup of the production database in the eastern United States.
2. Keep that backup for 30 days.
3. Restore it into an empty database.
4. Run the migration status check and read one group-owned row back.
5. Record the backup time, the restore time, and whether the row came back.

## This drill

No production database exists yet, so this note does not claim a restore of the
production data was executed. The first production drill happens after the
production project is created, and this file is where the result is written.

## Drill 2026-12-16 — local real-Postgres stack

Until production exists, the drill runs on the docker-compose Postgres service
(Postgres 16, the same engine as production — docker-compose.yml header), which
is the real stack local runs and CI share. The backup and restore ran through
`tools/dev/db-backup.sh` (002/NFR-005, T-031/T-131), the daily-backup script the
production host schedules; retention prunes dumps older than 30 days.

Source: database `xnurse` in container `x-nurse-postgres-1` (volume
`xnurse-postgres`, long-lived dev/CI data).

| Step | Result |
| --- | --- |
| Backup | `pg_dump -Fc`, 2.0 MB, ~1 s (script-reported 0 s) |
| Restore into empty database | `xnurse_restore_check` created empty, `pg_restore` ~1–3 s, zero errors |
| Migration status check | 52 migrations applied in the restored database, identical to the source `SequelizeMeta`; identical to the source's applied set |
| Group-owned row read back | `groups` returned all 5 source rows; the sampled row id matched the source |

One migration file has no row in the source database:
`20261216120000-product-publications` was merged on 2026-12-16 and the long-lived
volume predates it; CI and fresh databases apply all 53. This is source lag, not
a restore defect — the restored database matched the source exactly.

Retention: the script keeps `xnurse-*.dump` files for 30 days and prunes older
files on every backup run (no file was old enough to prune on 2026-12-16).

## Drill 2026-12-26 — the script of the owner's server

`infra/server/backup.sh` (035/T-009) ran in disposable PostgreSQL 16 containers with the real
`pg_dump`, `age`, and `rclone`. No server and no remote storage were used: the remote was a
local directory. The first drill on the server is 035/T-022.

| Step | Result |
| --- | --- |
| Backup as a role without `BYPASSRLS` | Refused by `pg_dump`, and no file or success was recorded |
| Backup as the backup role | One encrypted dump of 2.8 MB, and one file with the roles and the counts |
| Restore into an empty second cluster | 115 migrations and 406 products, equal to the source |
| Structure | 154 tables and 226 row-level security policies, equal to the source |
| Restore over an existing database, and with another key | Refused |
