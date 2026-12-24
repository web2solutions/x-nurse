// Attaches one guide record for the two-connection lock e2e (006/FR-010). Playwright at the
// repository root cannot resolve workspace packages under the isolated Bun linker, so this
// helper runs inside Bun. Runtime apps never import this file.
import { createSequelize, PostgresGuideStore } from '../packages/adapters/src/index.ts';

const databaseUrl = process.env.DATABASE_URL;
const raw = process.env.GUIDE_ATTACH;
if (!databaseUrl) {
  throw new Error('DATABASE_URL is required.');
}
if (!raw) {
  throw new Error('GUIDE_ATTACH is required.');
}
const record = JSON.parse(raw);
const sequelize = createSequelize(databaseUrl);
try {
  const status = await new PostgresGuideStore(sequelize).apply(
    record,
    new Date(process.env.GUIDE_ATTACH_AT ?? Date.now()),
    process.env.GUIDE_ATTACH_ID ?? record.slug,
  );
  process.stdout.write(`${status}\n`);
} finally {
  await sequelize.close();
}
