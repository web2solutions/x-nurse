export type Env = Record<string, string | undefined>;

/** API settings read once from the environment; a missing database fails at start-up. */
export default class ApiConfig {
  readonly databaseUrl: string;

  readonly host: string;

  readonly port: number;

  readonly allowedOrigins: readonly string[];

  readonly accessTokenSecret: string;

  /**
   * Multiplier of the per-address mail attempt budgets (sign_up, confirm, recovery;
   * 002/FR-021), default 1. A human client never sends 20 recovery mails in 15 minutes from
   * one address, but an automated e2e suite on the shared development database does (XNU-93);
   * the e2e stack raises the mail budgets instead of weakening the limiter. Sign-in and the
   * 007/FR-008 social budgets (follow_request, comment) are never scaled.
   */
  readonly attemptLimitScale: number;

  /** Origin of the customer web app; e-mail links point to it. */
  readonly appOrigin: string;

  readonly mailpitUrl: string;

  readonly mailFrom: string;

  /** Base64 AES-256 key that seals operator second-factor secrets. */
  readonly operatorSecretKey: string;

  /** Shared secret of the /v1/jobs/* routes (002/plan); never a member or operator token. */
  readonly jobSecret: string;

  /**
   * Where the request log is appended when set. A line is the method, the path, and the
   * status — never a body value like a load, a repetition count, a rest, or plates (007/FR-011).
   */
  readonly apiLogFile: string | undefined;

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
    const secret = env.ACCESS_TOKEN_SECRET ?? '';
    if (secret.length < 32) {
      throw new Error('ACCESS_TOKEN_SECRET is required, at least 32 characters.');
    }
    const appOrigin = URL.canParse(env.APP_ORIGIN ?? '') ? new URL(env.APP_ORIGIN!).origin : 'null';
    if (appOrigin === 'null') {
      throw new Error('APP_ORIGIN must be the origin of the customer web app.');
    }
    if (env.APP_ENV === 'production' || env.NODE_ENV === 'production') {
      throw new Error('Production mail (Gmail, 002/FR-028) is not wired yet; the API refuses to start in production.');
    }
    if (!env.MAILPIT_URL) {
      throw new Error('MAILPIT_URL is required: local and CI mail goes to Mailpit (docker-compose.yml).');
    }
    const operatorKey = env.OPERATOR_SECRET_KEY ?? '';
    if (Buffer.from(operatorKey, 'base64').length !== 32) {
      throw new Error('OPERATOR_SECRET_KEY is required: 32 random bytes, base64 encoded.');
    }
    const jobSecret = env.JOB_SECRET ?? '';
    if (jobSecret.length < 32) {
      throw new Error('JOB_SECRET is required, at least 32 characters; pg_cron sends it to /v1/jobs/*.');
    }
    this.operatorSecretKey = operatorKey;
    this.jobSecret = jobSecret;
    const scale = Number(env.ATTEMPT_LIMIT_SCALE ?? '1');
    this.attemptLimitScale = Number.isInteger(scale) && scale >= 1 ? scale : 1;
    this.apiLogFile = env.API_LOG_FILE?.trim() || undefined;
    this.accessTokenSecret = secret;
    this.appOrigin = appOrigin;
    this.mailpitUrl = env.MAILPIT_URL;
    this.mailFrom = env.MAIL_FROM ?? 'no-reply@x-nurse.local';
    this.databaseUrl = databaseUrl;
    this.host = env.API_HOST?.trim() || '127.0.0.1';
    this.port = port;
    this.allowedOrigins = Object.freeze(origins.filter((origin) => origin !== ''));
  }
}
