# Panel SQLite recovery points

This procedure is administrative. It requires the server owner's explicit maintenance authorization. Development and browser acceptance exercises use only the disposable panel laboratory. No production command is implied by a merge to dev.

Each component/version has one stable `panel.db.before-COMPONENT-VERSION-recovery.sqlite` and a private `.manifest.json`. Both are mode 600. The manifest is published before the final copy, after a WAL-consistent `VACUUM INTO` and integrity check. A retry reuses the original creation and expiry. A copy expires at the earlier of 24 hours and any retained request, metric or origin deadline it contains. Expired copies are removed; their metadata remains as a tombstone. Cleanup also handles older unmanifested copies and private interrupted temporary directories.

While the agent runs, an unreferenced timer targets the earliest deadline. Startup and scheduled pruning provide additional cleanup. No software can physically erase a file while its machine is powered off; clean expired recovery files before granting access or resuming migration after downtime. Copies are never served by the panel.

## Restore within the valid window

1. Stop the panel agent in the authorized maintenance window. Keep the public product and its PostgreSQL database separate from this procedure.
2. Read the manifest. Check its filename, `expiresAt > Date.now()` and mode 600. Open the copy read-only and require `PRAGMA integrity_check` to return `ok`. An expired, missing or invalid copy is never a restore candidate.
3. With every writer stopped, open the current panel SQLite file and run `PRAGMA wal_checkpoint(TRUNCATE)`, then close it. Copy the valid recovery file to a private mode-600 temporary file beside `panel.db`, sync it, and atomically rename it to `panel.db`. Remove only the stopped database's `panel.db-wal` and `panel.db-shm` sidecars. Do not create an unmanaged extra copy containing visitor addresses.
4. Run the compatible former agent, verify SQLite integrity and its schema version, and inspect coverage. Retained logs can recover eligible requests through historical replay; replay must never perform firewall actions. Do not claim that a restore recovers records written after its recovery point unless replay verifies them.

## Deliberately restart an expired, failed attempt

An automatic retry after expiry fails closed instead of renewing its recovery point. The original database is still the source. Before a new attempt, an operator must inspect the migration error and verify that the former schema remains usable. `PanelSchema.beginRecovery(component, version)` is the explicit administrative operation: it checks source integrity, applies compatible retention pruning, removes the expired metadata/copy and creates a new verified recovery point. It does not apply the migration or start a service. It rejects a recovery point that has not expired.

Run from a trusted checkout matching the intended release, using its pinned Bun. Supply the exact private database path, component and target version. The following snippet is a procedure reference, not an automatic startup step:

```sh
PANEL_DB=/var/lib/xnurse-panel-agent/panel.db \
PANEL_COMPONENT=request-evidence PANEL_VERSION=1 \
/opt/xnurse/bun/current/bun --no-env-file - <<'TS'
import { Database } from 'bun:sqlite';
import PanelSchema from './infra/server/panel/schema.ts';
const { PANEL_DB, PANEL_COMPONENT, PANEL_VERSION } = process.env;
if (!PANEL_DB || !PANEL_COMPONENT || !PANEL_VERSION) throw new Error('Explicit recovery inputs required.');
const file = new Database(PANEL_DB, { strict: true });
try {
  new PanelSchema(file).beginRecovery(PANEL_COMPONENT, Number(PANEL_VERSION));
} finally {
  file.close();
}
TS
```

After checking the new manifest and snapshot, deliberately resume the migration and verify the panel. A corrupt source or invalid retention timestamps require repair of that source first; do not repeatedly copy it or change expiry metadata to hide the failure. Files already past their data deadline are never carried into a new recovery point.

The filesystem/SQLite regressions in `server-panel-schema-retention.test.ts` cover exact expiry, retry/restart tombstones, source pruning and an interrupted manifest-first publication. `server-panel-schema.test.ts` proves the WAL-consistent snapshot and transactional rollback. Browser acceptance and Linux operational recovery remain integration gates.
