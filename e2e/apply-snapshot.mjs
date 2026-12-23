// Applies one catalog snapshot row for the provenance e2e (003/AC-031.2). Playwright at the
// repository root cannot resolve workspace packages under the isolated Bun linker, so this
// helper runs inside Bun, which can. Runtime apps never import this file.
import { CatalogProfile } from '../packages/application/src/index.ts';
import { createSequelize, PostgresCatalogSnapshotStore } from '../packages/adapters/src/index.ts';

const databaseUrl = process.env.DATABASE_URL;
const raw = process.env.SNAPSHOT_DRAFT;
if (!databaseUrl) {
  throw new Error('DATABASE_URL is required.');
}
if (!raw) {
  throw new Error('SNAPSHOT_DRAFT is required.');
}
const draft = JSON.parse(raw);
const sourceKey = process.env.SNAPSHOT_SOURCE;
const sequelize = createSequelize(databaseUrl);
try {
  await new PostgresCatalogSnapshotStore(sequelize).apply([{
    ...draft,
    halfLife: draft.halfLife ?? null,
    primaryRoute: draft.primaryRoute ?? null,
    profile: draft.profile ?? CatalogProfile.blank(),
    ...(sourceKey ? { sourceKey } : {}),
  }], new Date(process.env.SNAPSHOT_AT ?? Date.now()));
} finally {
  await sequelize.close();
}
