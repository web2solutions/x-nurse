import {
  ApiLogin, createSequelize, RequestTrace, type SequelizePool,
} from '@x-nurse/adapters';
import type { Sequelize } from 'sequelize';
import ApiConfig, { type Env } from './api-config';
import ClientAddress from './client-address';
import ContentRoutes from './content-routes';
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
import Router, { type Route } from './router';
import SecurityEvents from './security-events';
import type Server from './server';
import type { Address } from './server';
import SharedServices, { type HttpFetch } from './shared-services';

export type OpenDatabase = (url: string, pool: SequelizePool) => Sequelize;

export type ApplicationOptions = {
  readonly open?: OpenDatabase;
  readonly fetch?: HttpFetch;
};

/**
 * The life of the backend (decision 0059): settings, database, modules, and web server. It
 * injects the routes of the modules in the server and closes the requests before the database.
 */
export default class Application {
  readonly config: ApiConfig;

  /** The web server with every route. `start` also checks the database role before it listens. */
  readonly server: Server;

  /** Every route, for the checks that read them all (039/AC-007.3). */
  readonly routes: readonly Route[];

  /** The log of requests and errors, or null outside production (038). */
  readonly trace: RequestTrace | null;

  readonly #shared: SharedServices;

  readonly #database: Sequelize;

  /** The role check, from the call of `start`. */
  #verifying: Promise<void> | undefined;

  #stopping: Promise<void> | undefined;

  constructor(env: Env, options: ApplicationOptions = {}) {
    this.config = new ApiConfig(env);
    const { trace } = this.config;
    const file = trace?.file === undefined ? null : new RequestLog(trace.file);
    this.trace = trace && new RequestTrace({
      version: trace.version,
      write: (line) => { if (file) { file.write(line); } else { process.stdout.write(`${line}\n`); } },
    });
    const database = (options.open ?? createSequelize)(
      this.config.databaseUrl,
      { max: this.config.databasePoolMax },
    );
    this.#database = this.trace?.database(database) ?? database;
    const fetchImpl = options.fetch ?? fetch;
    const shared = new SharedServices({
      config: this.config,
      database: this.#database,
      fetchImpl: this.trace?.fetch(fetchImpl) ?? fetchImpl,
      trace: this.trace,
      nameGuard: PublicNameGuard.load(env, env.HOME),
    });
    this.server = Application.#webServer(shared, this.trace);
    this.#shared = shared;
    const content = new ContentRoutes(shared.readCache, shared.siteRefresh);
    this.routes = Application.#modules(shared).flatMap((module) => content.wrap(module.routes()));
    this.server.register(this.routes);
  }

  /** Fails when the database role could bypass row-level security (035/NFR-006). */
  async verify(): Promise<void> {
    await ApiLogin.assertLeastPrivilege(this.#database);
  }

  /** The address in use, or null when `stop` arrived before the server could listen. */
  async start(): Promise<Address | null> {
    if (this.#stopping === undefined) {
      this.#verifying = this.verify();
      try {
        await this.#verifying;
        if (this.#stopping === undefined) {
          const { host, port, sharedPort: shared } = this.config;
          return await this.server.start({ host, port, shared });
        }
      } catch (error) {
        // `stop` rejects with the same failure of the check, so only this one is thrown.
        // Expected: that failure is thrown below, and `serve.ts` keeps it.
        await this.stop().catch(() => {});
        throw error;
      }
    }
    await this.#stopping;
    return null;
  }

  /**
   * Safe to call more than once: every caller waits for the same closing. It waits for a
   * role check that already began, and rejects when that check fails.
   */
  stop(): Promise<void> {
    this.#stopping ??= this.#close();
    return this.#stopping;
  }

  async #close(): Promise<void> {
    try {
      await this.#verifying;
    } finally {
      try {
        await this.server.stop();
      } finally {
        this.#shared.close();
        await this.#database.close();
        this.trace?.flush();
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

  static #webServer({ config, mailer }: SharedServices, trace: RequestTrace | null): Server {
    const owner = config.mail.mode === 'smtp' ? config.mail.securityTo : 'security@x-nurse.local';
    const file = config.apiLogFile;
    const requests = file === undefined ? undefined : new RequestLog(file);
    const log = requests && ((line: string) => requests.write(line));
    // In production nothing is written beside the lines of the trace (038/FR-013).
    const report = log ?? (trace ? ((line: string) => trace.log(line)) : undefined);
    return new ElysiaServer(new RequestPipeline({
      router: new Router(),
      allowedOrigins: config.allowedOrigins,
      address: new ClientAddress(config.clientAddressHeader),
      security: new SecurityEvents(
        config.accessTokenSecret,
        (alert, reference) => mailer.sendSecurityAlert(owner, alert, reference),
      ),
      ...(log ? { log } : {}),
      ...(report ? { report } : {}),
      ...(trace ? { trace } : {}),
    }));
  }
}
