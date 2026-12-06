import { ApiLogin, createSequelize, DatabaseHealth } from '@x-nurse/adapters';
import type { Sequelize } from 'sequelize';
import ApiConfig, { type Env } from './api-config';
import ApiServer from './api-server';
import HealthController from './health-controller';
import Router from './router';

export type OpenDatabase = (url: string) => Sequelize;

/** Composition root: the only place that wires adapters to controllers. */
export default class Container {
  readonly config: ApiConfig;

  readonly sequelize: Sequelize;

  readonly router: Router;

  constructor(env: Env, open: OpenDatabase = createSequelize) {
    this.config = new ApiConfig(env);
    this.sequelize = open(this.config.databaseUrl);
    const health = new HealthController(new DatabaseHealth(this.sequelize));
    this.router = new Router().add('GET', '/v1/health', () => health.get());
  }

  /** Fails start-up when the database role could bypass row-level security. */
  async verify(): Promise<void> {
    await ApiLogin.assertLeastPrivilege(this.sequelize);
  }

  server(): ApiServer {
    return new ApiServer(this.router, this.config.allowedOrigins);
  }

  async close(): Promise<void> {
    await this.sequelize.close();
  }
}
