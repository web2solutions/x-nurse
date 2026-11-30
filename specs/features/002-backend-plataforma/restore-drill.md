# Restore drill

Spec 002 NFR-005: a daily database backup is kept 30 days, and a restore has to be tested.

## Procedure

1. Take the daily backup of the production database in the eastern United States.
2. Keep that backup for 30 days.
3. Restore it into an empty database.
4. Run the migration status check and read one group-owned row back.
5. Record the backup time, the restore time, and whether the row came back.

## This drill

No production database exists yet, so this note does not claim a restore was executed. The first drill happens after the production project is created, and this file is where the result is written.
