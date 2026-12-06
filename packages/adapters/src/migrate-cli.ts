import { pathToFileURL } from 'node:url';
import type { Sequelize } from 'sequelize';

import ApiLogin from './api-login';
import {
  createSequelize, migrateDown, migrateUp, migrationsDirectory,
} from './migrate';

export const databaseRequired = [
  'MIGRATION_DATABASE_URL is required.',
  'The pipeline applies migrations; do not apply them by hand.',
].join(' ');

export type MigrateEnv = Record<string, string | undefined>;

/**
 * Applies the migrations as the owner role (MIGRATION_DATABASE_URL), then creates or updates
 * the least-privileged API login named by DATABASE_URL.
 */
export async function runMigrateCli(
  env: MigrateEnv,
  command: string | undefined,
  open: (url: string) => Sequelize,
): Promise<void> {
  const ownerUrl = env.MIGRATION_DATABASE_URL;
  if (!ownerUrl) {
    throw new Error(databaseRequired);
  }
  const login = env.DATABASE_URL ? new ApiLogin(env.DATABASE_URL) : null;
  const sequelize = open(ownerUrl);
  try {
    if (command === 'down') {
      await migrateDown(sequelize, migrationsDirectory);
    } else {
      await migrateUp(sequelize, migrationsDirectory);
      await login?.ensure(sequelize);
    }
  } finally {
    await sequelize.close();
  }
}

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(entry).href) {
  await runMigrateCli(process.env, process.argv[2], createSequelize);
}
