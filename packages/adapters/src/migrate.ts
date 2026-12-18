import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { QueryInterface, Sequelize } from 'sequelize';
import { SequelizeStorage, Umzug } from 'umzug';
import PoolerClient from './pooler-client';

/** The migrations this package owns, applied in name order. */
export const migrationsDirectory = new URL('../migrations/', import.meta.url);

/** A capped pool for the transaction pooler: one connection, released as soon as it is idle. */
export type SequelizePool = { readonly max: number };

export function createSequelize(databaseUrl: string, pool?: SequelizePool): Sequelize {
  if (pool === undefined) {
    return new Sequelize(databaseUrl, {
      dialect: 'postgres',
      logging: false,
    });
  }
  if (!Number.isInteger(pool.max) || pool.max < 1) {
    throw new Error('The database pool max must be a positive integer.');
  }
  // The transaction pooler (port 6543) must not keep a named prepared statement
  // on a connection that the next request may not get back. PoolerClient strips
  // the name; the pool itself stays at the given max, idle connections close.
  const dialectModule = Object.assign(Object.create(pg), { Client: PoolerClient });
  return new Sequelize(databaseUrl, {
    dialect: 'postgres',
    logging: false,
    dialectModule,
    pool: { max: pool.max, min: 0, idle: 0 },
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
