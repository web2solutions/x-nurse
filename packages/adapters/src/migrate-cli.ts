import { pathToFileURL } from 'node:url';
import type { Sequelize } from 'sequelize';

import { createSequelize, migrateDown, migrateUp } from './migrate';

export const databaseRequired = [
  'DATABASE_URL is required.',
  'The pipeline applies migrations; do not apply them by hand.',
].join(' ');

export async function runMigrateCli(
  databaseUrl: string | undefined,
  command: string | undefined,
  open: (url: string) => Sequelize,
): Promise<void> {
  if (!databaseUrl) {
    throw new Error(databaseRequired);
  }
  const directory = new URL('../migrations/', import.meta.url);
  const sequelize = open(databaseUrl);
  try {
    if (command === 'down') {
      await migrateDown(sequelize, directory);
    } else {
      await migrateUp(sequelize, directory);
    }
  } finally {
    await sequelize.close();
  }
}

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(entry).href) {
  await runMigrateCli(process.env.DATABASE_URL, process.argv[2], createSequelize);
}
