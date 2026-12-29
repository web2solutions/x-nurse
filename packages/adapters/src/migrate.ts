import { fileURLToPath } from 'node:url';
import { QueryInterface, Sequelize } from 'sequelize';
import { SequelizeStorage, Umzug } from 'umzug';
import { BackendError } from '@x-nurse/domain';

/** The migrations this package owns, applied in name order. */
export const migrationsDirectory = new URL('../migrations/', import.meta.url);

/** The most connections a process opens. Without it, the default of Sequelize counts: 5. */
export type SequelizePool = { readonly max: number };

export function createSequelize(databaseUrl: string, pool?: SequelizePool): Sequelize {
  if (pool !== undefined && (!Number.isInteger(pool.max) || pool.max < 1)) {
    throw new BackendError('internal', 'config.invalid', 'The database pool max must be a positive integer.');
  }
  return new Sequelize(databaseUrl, {
    dialect: 'postgres',
    logging: false,
    ...(pool === undefined ? {} : { pool: { max: pool.max } }),
  });
}

function createMigrator(sequelize: Sequelize, directory: URL): Umzug<QueryInterface> {
  return new Umzug({
    migrations: {
      glob: ['*.cjs', { cwd: fileURLToPath(directory) }],
    },
    context: sequelize.getQueryInterface(),
    storage: new SequelizeStorage({ sequelize }),
    logger: undefined,
  });
}

export async function migrateUp(sequelize: Sequelize, directory: URL): Promise<void> {
  await createMigrator(sequelize, directory).up();
}

export async function migrateDown(sequelize: Sequelize, directory: URL): Promise<void> {
  await createMigrator(sequelize, directory).down({ to: 0 });
}
