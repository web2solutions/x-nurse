import { BackendError } from '@x-nurse/application';

export type Env = Record<string, string | undefined>;

export type PhotoReaderConfig = { readonly endpoint: string; readonly key: string };

/** API settings read once from the environment; a missing database fails at start-up. */
export default class ApiConfig {
  readonly databaseUrl: string;

  /**
   * The most database connections this instance opens (035/FR-016). During a reload up to four
   * instances run, and together they must stay under the 40 of the server: 8 at most each.
   * Default 5: with more, heavy reads wait for the processor and not for a connection.
   */
  readonly databasePoolMax: number;

  /** Absolute private root shared with the local lake exporter; unset keeps SQL-only custody. */
  readonly lakeCustomerRoot: string | undefined;

  readonly host: string;

  readonly port: number;

  /**
   * Whether the other instances of this API listen on the same port (035/FR-016). Only PM2 sets
   * it: without it, a second API started by mistake fails instead of taking half of the requests.
   */
  readonly sharedPort: boolean;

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

  /**
   * Origin of the backoffice; operator invite links point to it (003/FR-004). Null when unset:
   * invites are then refused rather than mailed with a wrong link.
   */
  readonly backofficeOrigin: string | null;

  /**
   * Account mail: the SMTP queue of the same host in production (002/FR-028, 035/FR-009),
   * and Mailpit in local and CI. The union narrows so nothing mixes the two. `securityTo`
   * receives the security alerts of the operation: the sender address has no inbox.
   */
  readonly mail:
  | {
    readonly mode: 'smtp'; readonly host: string; readonly port: number;
    readonly from: string; readonly securityTo: string;
  }
  | { readonly mode: 'mailpit'; readonly url: string; readonly from: string };

  /** Base64 AES-256 key that seals operator second-factor secrets. */
  readonly operatorSecretKey: string;

  /**
   * Master keys of the health-field envelope (002/T-114): comma-separated `keyId:base64(32
   * bytes)`; the last listed id seals new values and earlier ids keep opening old ones (ASVS
   * 6.2.4). Keys live in the host secret store, never in the database (ASVS 6.4.2).
   */
  readonly healthFieldKeys: Readonly<Record<string, Buffer>>;

  /** Shared secret of the /v1/jobs/* routes (002/plan); never a member or operator token. */
  readonly jobSecret: string;

  /**
   * The PTAX bulletins endpoint the hourly rate job reads (002/FR-012); the official Central
   * Bank OData service unless overridden (a local stub in the e2e suite).
   */
  readonly ptaxUrl: string;

  /** Public origin of the site; the links people open point to it. */
  readonly siteOrigin: string;

  /**
   * Where this API reaches each instance of the site for the signed refresh (002/FR-024,
   * 035/FR-003, AC-016.3). Every instance keeps its own cache marks, so all of them are listed. On
   * the server they are local addresses, so the call never leaves the host. Default: the public
   * origin, which is right only for one instance.
   */
  readonly siteInternalOrigins: readonly string[];

  /**
   * HMAC secrets of the signed site refresh call, newest first (005/FR-019). One or two
   * entries: during a rotation the site accepts the previous secret until it is replaced.
   * Each is at least 32 characters and lives only in the host secret store (ASVS 6.4.2).
   */
  readonly siteRefreshSecrets: readonly string[];

  /**
   * The cache of the public reads (039/FR-006, decision 0067): the local Redis, the default time
   * to live of an answer, and a name apart for each release. Null keeps every read on the database.
   */
  readonly readCache: {
    readonly url: string; readonly seconds: number; readonly namespace: string;
  } | null;

  /**
   * Where the request log is appended when set. A line is the correlation id (XNU-42), the
   * method, the path, and the status — never a body value like a load, a repetition count,
   * a rest, or plates (007/FR-011). Unexpected errors go to standard error when it is unset
   * (002/AC-032.2).
   */
  readonly apiLogFile: string | undefined;

  /** Where the lines of each request and error go, or null to write none (038). */
  readonly trace: { readonly version: string; readonly file: string | undefined } | null;

  /**
   * The one header the host in front of the API sets to the client address, in lower case
   * (002/FR-021). Null when nothing is in front: the socket address is the client then. Set it
   * only where the host overwrites a value the client sends.
   */
  readonly clientAddressHeader: string | null;

  /**
   * Google sign-in (001/FR-001, decision 0038). Null when no client id is set: the Google
   * route then refuses. The client secret stays on the host and is never sent to the browser.
   */
  readonly google: {
    readonly clientId: string;
    readonly clientSecret: string | null;
    readonly tokenInfoUrl: string;
  } | null;

  /**
   * The VAPID identity the device-alerts job signs pushes with (001/FR-047). Null when the
   * three PUSH_VAPID_* variables are unset: the feature stays off and no device is registered
   * or alerted. All three or none — a partial set fails at start-up.
   */
  readonly pushVapid: {
    readonly subject: string; readonly publicKey: string; readonly privateKey: string;
  } | null;

  /**
   * The label-photo extraction service (001/FR-027, decision 0029): an outside model
   * the server may call only with the label image bytes. Null when unset: the proposal
   * endpoint then fails closed. Endpoint and key are both required to turn the feature on.
   */
  readonly labelReader: PhotoReaderConfig | null;

  /** Claude reads the meal photo (021/FR-010, decision 0033). The key alone turns it on. */
  readonly mealReader: PhotoReaderConfig | null;

  /** The free reader that answers when Claude cannot (021/FR-017). Both values or neither. */
  readonly freeMealReader: PhotoReaderConfig | null;

  constructor(env: Env) {
    const databaseUrl = env.DATABASE_URL?.trim();
    if (!databaseUrl) {
      throw new BackendError('internal', 'config.invalid', 'DATABASE_URL is required. Copy .env.example to .env for local development.');
    }
    const port = Number(env.API_PORT ?? '8788');
    if (!Number.isInteger(port) || port < 0 || port > 65535) {
      throw new BackendError('internal', 'config.invalid', 'API_PORT must be a port number.');
    }
    const sharedPort = env.API_SHARED_PORT?.trim() || 'off';
    if (!['on', 'off'].includes(sharedPort)) {
      throw new BackendError('internal', 'config.invalid', 'API_SHARED_PORT must be on or off.');
    }
    const poolMax = env.DATABASE_POOL_MAX?.trim() || '5';
    if (!/^[1-8]$/u.test(poolMax)) {
      throw new BackendError('internal', 'config.invalid', 'DATABASE_POOL_MAX must be a whole number from 1 to 8.');
    }
    const origins = (env.ALLOWED_ORIGINS ?? '').split(',').map((origin) => origin.trim());
    if (origins.includes('*')) {
      throw new BackendError('internal', 'config.invalid', 'ALLOWED_ORIGINS must list origins; a wildcard is not allowed.');
    }
    const secret = env.ACCESS_TOKEN_SECRET ?? '';
    if (secret.length < 32) {
      throw new BackendError('internal', 'config.invalid', 'ACCESS_TOKEN_SECRET is required, at least 32 characters.');
    }
    const appOrigin = URL.canParse(env.APP_ORIGIN ?? '') ? new URL(env.APP_ORIGIN!).origin : 'null';
    if (appOrigin === 'null') {
      throw new BackendError('internal', 'config.invalid', 'APP_ORIGIN must be the origin of the customer web app.');
    }
    const backofficeRaw = env.BACKOFFICE_ORIGIN?.trim() ?? '';
    if (backofficeRaw !== '' && !URL.canParse(backofficeRaw)) {
      throw new BackendError('internal', 'config.invalid', 'BACKOFFICE_ORIGIN must be the origin of the backoffice web app.');
    }
    if (env.APP_ENV === 'production' || env.NODE_ENV === 'production' || env.SMTP_HOST?.trim()) {
      this.mail = ApiConfig.#parseSmtp(env);
    } else {
      if (!env.MAILPIT_URL) {
        throw new BackendError('internal', 'config.invalid', 'MAILPIT_URL is required: local and CI mail goes to Mailpit (docker-compose.yml).');
      }
      this.mail = Object.freeze({
        mode: 'mailpit',
        url: env.MAILPIT_URL,
        from: env.MAIL_FROM ?? 'no-reply@x-nurse.local',
      });
    }
    const operatorKey = env.OPERATOR_SECRET_KEY ?? '';
    if (Buffer.from(operatorKey, 'base64').length !== 32) {
      throw new BackendError('internal', 'config.invalid', 'OPERATOR_SECRET_KEY is required: 32 random bytes, base64 encoded.');
    }
    const jobSecret = env.JOB_SECRET ?? '';
    if (jobSecret.length < 32) {
      throw new BackendError('internal', 'config.invalid', 'JOB_SECRET is required, at least 32 characters; pg_cron sends it to /v1/jobs/*.');
    }
    const siteRaw = env.SITE_URL?.trim() ?? '';
    if (!URL.canParse(siteRaw)) {
      throw new BackendError('internal', 'config.invalid', 'SITE_URL must be the origin of the public site.');
    }
    const siteInternal = (env.SITE_INTERNAL_URL?.trim() || siteRaw).split(',').map((url) => url.trim());
    if (siteInternal.some((url) => !/^https?:\/\//u.test(url) || !URL.canParse(url))) {
      throw new BackendError('internal', 'config.invalid', 'SITE_INTERNAL_URL must list the HTTP addresses where the API reaches each '
        + 'instance of the site, separated by commas.');
    }
    const siteSecrets = (env.SITE_REFRESH_SECRET ?? '')
      .split(',')
      .map((value) => value.trim());
    if (siteSecrets.length < 1 || siteSecrets.length > 2
      || siteSecrets.some((value) => value.length < 32)) {
      throw new BackendError('internal', 'config.invalid', 'SITE_REFRESH_SECRET is required: one or two comma-separated HMAC secrets '
        + 'of at least 32 characters.');
    }
    this.operatorSecretKey = operatorKey;
    this.jobSecret = jobSecret;
    const ptaxRaw = (env.PTAX_URL ?? 'https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1'
      + '/odata/CotacaoDolarPeriodo').trim();
    if (!URL.canParse(ptaxRaw)) {
      throw new BackendError('internal', 'config.invalid', 'PTAX_URL must be the PTAX bulletins endpoint the hourly rate job reads.');
    }
    this.ptaxUrl = ptaxRaw;
    this.siteOrigin = new URL(siteRaw).origin;
    this.siteInternalOrigins = Object.freeze([
      ...new Set(siteInternal.map((url) => new URL(url).origin)),
    ]);
    this.siteRefreshSecrets = Object.freeze(siteSecrets);
    this.healthFieldKeys = ApiConfig.#parseHealthFieldKeys(env.HEALTH_FIELD_KEYS ?? '');
    const scale = Number(env.ATTEMPT_LIMIT_SCALE ?? '1');
    this.attemptLimitScale = Number.isInteger(scale) && scale >= 1 ? scale : 1;
    this.apiLogFile = env.API_LOG_FILE?.trim() || undefined;
    const production = env.APP_ENV === 'production' || env.NODE_ENV === 'production';
    this.trace = production || env.API_TRACE_FILE?.trim() ? Object.freeze({
      version: env.RELEASE_ID?.trim().replace(/-try$/u, '') || 'local',
      file: env.API_TRACE_FILE?.trim() || undefined,
    }) : null;
    const addressHeader = env.CLIENT_ADDRESS_HEADER?.trim().toLowerCase() ?? '';
    if (!/^[a-z0-9-]*$/u.test(addressHeader)) {
      throw new BackendError('internal', 'config.invalid', 'CLIENT_ADDRESS_HEADER must be one header name.');
    }
    this.clientAddressHeader = addressHeader || null;
    this.pushVapid = ApiConfig.#parsePushVapid(env);
    this.labelReader = ApiConfig.#parsePhotoReader(env, 'LABEL_READER');
    this.mealReader = ApiConfig.#parsePhotoReader(env, 'MEAL_READER', 'https://api.anthropic.com');
    this.freeMealReader = ApiConfig.#parsePhotoReader(env, 'MEAL_READER_FREE');
    this.google = ApiConfig.#parseGoogle(env);
    this.readCache = ApiConfig.#parseReadCache(env);
    this.accessTokenSecret = secret;
    this.appOrigin = appOrigin;
    this.backofficeOrigin = backofficeRaw === '' ? null : new URL(backofficeRaw).origin;
    this.databaseUrl = databaseUrl;
    this.databasePoolMax = Number(poolMax);
    this.lakeCustomerRoot = env.LAKE_CUSTOMER_ROOT?.trim() || undefined;
    this.host = env.API_HOST?.trim() || '127.0.0.1';
    this.port = port;
    this.sharedPort = sharedPort === 'on';
    const listed = origins.filter((origin) => origin !== '');
    const required = [this.siteOrigin, appOrigin, this.backofficeOrigin]
      .filter((origin): origin is string => origin !== null);
    this.allowedOrigins = Object.freeze([...new Set([...listed, ...required])]);
  }

  /**
   * The mail queue of this host (decision 0057). The connection has no TLS and no password, and
   * the messages carry sign-in links, so any address outside the host is refused.
   */
  static #parseSmtp(env: Env): Extract<ApiConfig['mail'], { mode: 'smtp' }> {
    const host = env.SMTP_HOST?.trim() ?? '';
    if (!['127.0.0.1', '::1', 'localhost'].includes(host)) {
      throw new BackendError('internal', 'config.invalid', 'SMTP_HOST must be the mail queue of this host: 127.0.0.1, ::1, or localhost (decision 0057).');
    }
    const port = Number(env.SMTP_PORT?.trim() || '25');
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new BackendError('internal', 'config.invalid', 'SMTP_PORT must be a port number.');
    }
    return Object.freeze({
      mode: 'smtp',
      host,
      port,
      from: ApiConfig.#address(env.MAIL_FROM, 'MAIL_FROM', 'sends account mail'),
      securityTo: ApiConfig.#address(env.SECURITY_MAIL_TO, 'SECURITY_MAIL_TO', 'receives security alerts'),
    });
  }

  static #address(value: string | undefined, name: string, purpose: string): string {
    const address = value?.trim() ?? '';
    if (!/^[^\s@]+@[^\s@]+$/u.test(address)) {
      throw new BackendError('internal', 'config.invalid', `${name} must be the e-mail address that ${purpose}.`);
    }
    return address;
  }

  static #parseReadCache(env: Env): ApiConfig['readCache'] {
    const url = env.REDIS_URL?.trim() ?? '';
    if (url === '') return null;
    // The connection has no TLS and no password, so it never leaves the host.
    const local = URL.canParse(url) && (
      new URL(url).protocol === 'redis+unix:'
      || (new URL(url).protocol === 'redis:'
        && ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(url).hostname))
    );
    if (!local) {
      throw new BackendError('internal', 'config.invalid', 'REDIS_URL must be a Redis of this host: redis+unix:///path or redis://127.0.0.1.');
    }
    const seconds = Number(env.READ_CACHE_SECONDS?.trim() || '300');
    if (!Number.isInteger(seconds) || seconds < 1 || seconds > 86_400) {
      throw new BackendError('internal', 'config.invalid', 'READ_CACHE_SECONDS must be a whole number from 1 to 86400.');
    }
    return Object.freeze({ url, seconds, namespace: env.RELEASE_ID?.trim() || 'local' });
  }

  static #parseGoogle(env: Env): ApiConfig['google'] {
    const clientId = (env.GOOGLE_CLIENT_ID ?? env.X_COACH_GOOGLE_CLIENT_ID ?? '').trim();
    if (clientId === '') {
      return null;
    }
    const secret = (env.GOOGLE_CLIENT_SECRET ?? env.X_COACH_GOOGLE_CLIENT_SECRET ?? '').trim();
    const tokenInfoUrl = (env.GOOGLE_TOKENINFO_URL ?? 'https://oauth2.googleapis.com/tokeninfo').trim();
    if (!URL.canParse(tokenInfoUrl)) {
      throw new BackendError('internal', 'config.invalid', 'GOOGLE_TOKENINFO_URL must be the Google tokeninfo endpoint.');
    }
    const parsed = new URL(tokenInfoUrl);
    const google = parsed.protocol === 'https:'
      && parsed.hostname === 'oauth2.googleapis.com'
      && parsed.pathname === '/tokeninfo';
    const production = env.APP_ENV === 'production' || env.NODE_ENV === 'production';
    const testHost = parsed.hostname === '127.0.0.1'
      || parsed.hostname === 'localhost'
      || parsed.hostname === 'google.test';
    if (!google && (production || !testHost)) {
      throw new BackendError('internal', 'config.invalid', 'GOOGLE_TOKENINFO_URL must be the Google tokeninfo endpoint.');
    }
    return Object.freeze({
      clientId,
      clientSecret: secret === '' ? null : secret,
      tokenInfoUrl,
    });
  }

  /** All three VAPID variables or none (001/FR-047); the private key never leaves the host. */
  static #parsePushVapid(env: Env): ApiConfig['pushVapid'] {
    const publicKey = env.PUSH_VAPID_PUBLIC_KEY?.trim() ?? '';
    const privateKey = env.PUSH_VAPID_PRIVATE_KEY?.trim() ?? '';
    const subject = env.PUSH_VAPID_SUBJECT?.trim() ?? '';
    if (publicKey === '' && privateKey === '' && subject === '') {
      return null;
    }
    if (publicKey === '' || privateKey === '' || !/^(mailto:|https:)/u.test(subject)) {
      throw new BackendError(
        'internal',
        'config.invalid',
        'PUSH_VAPID_PUBLIC_KEY, PUSH_VAPID_PRIVATE_KEY and a mailto: PUSH_VAPID_SUBJECT '
        + 'are all required to turn device alerts on (001/FR-047).',
      );
    }
    return Object.freeze({ subject, publicKey, privateKey });
  }

  /**
   * Both the URL and the key of a photo reader, or neither (001/FR-027, 021/FR-015). A reader
   * with a default endpoint needs only the key. When
   * neither is set the feature stays off and its proposal endpoint fails closed.
   */
  static #parsePhotoReader(
    env: Env,
    name: 'LABEL_READER' | 'MEAL_READER' | 'MEAL_READER_FREE',
    defaultEndpoint = '',
  ): PhotoReaderConfig | null {
    const named = env[`${name}_URL`]?.trim() ?? '';
    const key = env[`${name}_KEY`]?.trim() ?? '';
    if (named === '' && key === '') {
      return null;
    }
    const endpoint = named === '' ? defaultEndpoint : named;
    if (!URL.canParse(endpoint)) {
      throw new BackendError('internal', 'config.invalid', `${name}_URL must be the endpoint of the photo reader.`);
    }
    if (key === '') {
      throw new BackendError('internal', 'config.invalid', `${name}_KEY is required with ${name}_URL.`);
    }
    return Object.freeze({ endpoint: new URL(endpoint).origin + new URL(endpoint).pathname, key });
  }

  static #parseHealthFieldKeys(raw: string): Readonly<Record<string, Buffer>> {
    const text = raw.trim();
    if (!text) {
      throw new BackendError('internal', 'config.invalid', 'HEALTH_FIELD_KEYS is required: comma-separated keyId:base64(32 bytes); '
        + 'generate one with node -e "console.log(require(\'node:crypto\').randomBytes(32).toString(\'base64\'))".');
    }
    const keys: Record<string, Buffer> = {};
    text.split(',').forEach((entry) => {
      const separator = entry.lastIndexOf(':');
      const id = entry.slice(0, separator).trim();
      const encoded = entry.slice(separator + 1).trim();
      const key = Buffer.from(encoded, 'base64');
      if (!/^[a-z0-9][a-z0-9_-]{0,31}$/u.test(id)) {
        throw new BackendError('internal', 'config.invalid', 'HEALTH_FIELD_KEYS ids are alphanumeric, at most 32 characters.');
      }
      if (key.length !== 32 || keys[id] !== undefined) {
        throw new BackendError('internal', 'config.invalid', `HEALTH_FIELD_KEYS entry "${id}" must be a unique 32-byte base64 key.`);
      }
      keys[id] = key;
    });
    return Object.freeze(keys);
  }
}
