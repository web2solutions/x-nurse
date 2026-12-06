import { fileURLToPath } from 'node:url';
import { QueryInterface, Sequelize } from 'sequelize';
import { SequelizeStorage, Umzug } from 'umzug';

/** The migrations this package owns, applied in name order. */
export const migrationsDirectory = new URL('../migrations/', import.meta.url);

export function createSequelize(databaseUrl: string): Sequelize {
  return new Sequelize(databaseUrl, {
    dialect: 'postgres',
    logging: false,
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
