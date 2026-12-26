import { ApiLogin, createSequelize } from '@x-nurse/adapters';
import type { Sequelize } from 'sequelize';
import ApiConfig, { type Env } from './api-config';
import ClientAddress from './client-address';
import ElysiaServer from './elysia-server';
import AccountModule from './modules/account-module';
import AffiliateModule from './modules/affiliate-module';
import CatalogModule from './modules/catalog-module';
import EditorialModule from './modules/editorial-module';
import HealthRecordModule from './modules/health-record-module';
import HouseholdModule from './modules/household-module';
import NutritionModule from './modules/nutrition-module';
import OperationsModule from './modules/operations-module';
import OperatorModule from './modules/operator-module';
import ProfessionalModule from './modules/professional-module';
import TrainingModule from './modules/training-module';
import type Module from './modules/module';
import PublicNameGuard from './public-name-guard';
import RequestLog from './request-log';
import RequestPipeline from './request-pipeline';
import Router from './router';
import SecurityEvents from './security-events';
import type Server from './server';
import type { Address } from './server';
import SharedServices, { type HttpFetch } from './shared-services';

export type OpenDatabase = (url: string) => Sequelize;

export type ApplicationOptions = {
  readonly open?: OpenDatabase;
  readonly fetch?: HttpFetch;
  /** Work that must end before the first request, such as the seed import. */
  readonly prepare?: () => Promise<void>;
};

/**
 * The life of the backend (decision 0059): settings, database, modules, and web server. It
 * injects the routes of the modules in the server and closes the requests before the database.
 */
export default class Application {
  readonly config: ApiConfig;

  /** The web server with every route. `start` also checks the database role before it listens. */
  readonly server: Server;

  readonly #database: Sequelize;

  readonly #prepare: () => Promise<void>;

  /** The role check and the preparation, from the call of `start`. */
  #preparing: Promise<void> | undefined;

  #stopping: Promise<void> | undefined;

  constructor(env: Env, options: ApplicationOptions = {}) {
    this.config = new ApiConfig(env);
    this.#database = (options.open ?? createSequelize)(this.config.databaseUrl);
    this.#prepare = options.prepare ?? (async () => {});
    const shared = new SharedServices({
      config: this.config,
      database: this.#database,
      fetchImpl: options.fetch ?? fetch,
      nameGuard: PublicNameGuard.load(env, env.HOME),
    });
    this.server = Application.#webServer(shared);
    Application.#modules(shared).forEach((module) => this.server.register(module.routes()));
  }

  /** Fails when the database role could bypass row-level security (035/NFR-006). */
  async verify(): Promise<void> {
    await ApiLogin.assertLeastPrivilege(this.#database);
  }

  /** The address in use, or null when `stop` arrived before the server could listen. */
  async start(): Promise<Address | null> {
    if (this.#stopping === undefined) {
      this.#preparing = this.#makeReady();
      try {
        await this.#preparing;
        if (this.#stopping === undefined) {
          const { host, port } = this.config;
          return await this.server.start({ host, port });
        }
      } catch (error) {
        // `stop` rejects with the same failure of the preparation, so only this one is thrown.
        await this.stop().catch(() => {});
        throw error;
      }
    }
    await this.#stopping;
    return null;
  }

  /**
   * Safe to call more than once: every caller waits for the same closing. It waits for a
   * preparation that already began, and rejects when that preparation fails.
   */
  stop(): Promise<void> {
    this.#stopping ??= this.#close();
    return this.#stopping;
  }

  async #makeReady(): Promise<void> {
    await this.verify();
    if (this.#stopping === undefined) {
      await this.#prepare();
    }
  }

  async #close(): Promise<void> {
    try {
      await this.#preparing;
    } finally {
      try {
        await this.server.stop();
      } finally {
        await this.#database.close();
      }
    }
  }

  static #modules(shared: SharedServices): Module[] {
    return [
      new AccountModule(shared),
      new AffiliateModule(shared),
      new CatalogModule(shared),
      new EditorialModule(shared),
      new HealthRecordModule(shared),
      new HouseholdModule(shared),
      new NutritionModule(shared),
      new OperationsModule(shared),
      new OperatorModule(shared),
      new ProfessionalModule(shared),
      new TrainingModule(shared),
    ];
  }

  static #webServer({ config, mailer }: SharedServices): Server {
    const owner = config.mail.mode === 'smtp' ? config.mail.securityTo : 'security@x-nurse.local';
    const file = config.apiLogFile;
    const requests = file === undefined ? undefined : new RequestLog(file);
    const log = requests && ((line: string) => requests.write(line));
    return new ElysiaServer(new RequestPipeline({
      router: new Router(),
      allowedOrigins: config.allowedOrigins,
      address: new ClientAddress(config.clientAddressHeader),
      security: new SecurityEvents(
        config.accessTokenSecret,
        (alert, reference) => mailer.sendSecurityAlert(owner, alert, reference),
      ),
      ...(log ? { log, report: log } : {}),
    }));
  }
}
