/* eslint-disable import/prefer-default-export, class-methods-use-this */
import type { Sequelize } from 'sequelize';

import { dryRunDatabase } from './dry-run-database';
import { migrateUp } from './migrate';

export class MigratedDatabase {
  async open(): Promise<Sequelize> {
    const sequelize = await dryRunDatabase();
    await migrateUp(sequelize, new URL('../migrations/', import.meta.url));
    return sequelize;
  }
}
