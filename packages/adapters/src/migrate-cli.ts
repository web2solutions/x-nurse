import { createSequelize, migrateDown, migrateUp } from './migrate';

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error(
    'DATABASE_URL is required. The pipeline applies migrations; do not apply them by hand.',
  );
}

const directory = new URL('../migrations/', import.meta.url);
const sequelize = createSequelize(databaseUrl);

try {
  if (process.argv[2] === 'down') {
    await migrateDown(sequelize, directory);
  } else {
    await migrateUp(sequelize, directory);
  }
} finally {
  await sequelize.close();
}
