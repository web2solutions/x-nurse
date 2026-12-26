import { ApiLogin, createSequelize } from '@x-nurse/adapters';
import type { Sequelize } from 'sequelize';
import ApiConfig, { type Env } from './api-config';
import Container, { type HttpFetch, type OpenDatabase } from './container';
import type Server from './server';
import type { Address } from './server';

export type ApplicationOptions = {
  readonly open?: OpenDatabase;
  readonly fetch?: HttpFetch;
  /** Work that must end before the first request, such as the seed import. */
  readonly prepare?: () => Promise<void>;
};

/**
 * The life of the backend (decision 0059): settings, database, handlers, and web server. It
 * injects the handlers in the server and closes the requests before the database.
 */
export default class Application {
  readonly #config: ApiConfig;

  readonly #database: Sequelize;

  readonly #server: Server;

  readonly #prepare: () => Promise<void>;

  /** The role check and the preparation, from the call of `start`. */
  #preparing: Promise<void> | undefined;

  #stopping: Promise<void> | undefined;

  constructor(env: Env, options: ApplicationOptions = {}) {
    this.#config = new ApiConfig(env);
    this.#database = (options.open ?? createSequelize)(this.#config.databaseUrl);
    this.#prepare = options.prepare ?? (async () => {});
    const container = new Container(env, () => this.#database, options.fetch);
    this.#server = container.httpServer().register(container.router.routes());
  }

  /** The address in use, or null when `stop` arrived before the server could listen. */
  async start(): Promise<Address | null> {
    if (this.#stopping === undefined) {
      this.#preparing = this.#makeReady();
      try {
        await this.#preparing;
        if (this.#stopping === undefined) {
          const { host, port } = this.#config;
          return await this.#server.start({ host, port });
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
    // Fails when the database role could bypass row-level security (035/NFR-006).
    await ApiLogin.assertLeastPrivilege(this.#database);
    if (this.#stopping === undefined) {
      await this.#prepare();
    }
  }

  async #close(): Promise<void> {
    try {
      await this.#preparing;
    } finally {
      try {
        await this.#server.stop();
      } finally {
        await this.#database.close();
      }
    }
  }
}
