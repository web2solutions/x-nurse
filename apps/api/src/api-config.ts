export type Env = Record<string, string | undefined>;

/** API settings read once from the environment; a missing database fails at start-up. */
export default class ApiConfig {
  readonly databaseUrl: string;

  readonly host: string;

  readonly port: number;

  readonly allowedOrigins: readonly string[];

  constructor(env: Env) {
    const databaseUrl = env.DATABASE_URL?.trim();
    if (!databaseUrl) {
      throw new Error('DATABASE_URL is required. Copy .env.example to .env for local development.');
    }
    const port = Number(env.API_PORT ?? '8788');
    if (!Number.isInteger(port) || port < 0 || port > 65535) {
      throw new Error('API_PORT must be a port number.');
    }
    const origins = (env.ALLOWED_ORIGINS ?? '').split(',').map((origin) => origin.trim());
    if (origins.includes('*')) {
      throw new Error('ALLOWED_ORIGINS must list origins; a wildcard is not allowed.');
    }
    this.databaseUrl = databaseUrl;
    this.host = env.API_HOST?.trim() || '127.0.0.1';
    this.port = port;
    this.allowedOrigins = Object.freeze(origins.filter((origin) => origin !== ''));
  }
}
