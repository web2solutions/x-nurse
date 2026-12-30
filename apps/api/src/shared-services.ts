import {
  AesSecretBox, ArgonHasher, authorizeAccess, bundledBreachedPasswords,
  HealthFieldVault, HmacAccessIssuer, HttpGoogleIdTokenVerifier, HttpSiteCaller,
  LocalCustomerCustody, MailpitMailer, nodeHmacSha1, PostgresAlertsStore, PostgresAttemptStore,
  PostgresAuditStore, PostgresAuthStore,
  PostgresCatalogStore, PostgresFileStore, PostgresOperatorStore, PostgresRecommendationStore,
  PostgresReminderStore, PostgresScheduledNews, PostgresSiteRefreshQueue,
  RandomTokens, RedisCacheStore, type RequestTrace, SmtpMailer, SystemClock,
  UuidSource, WebPushSender,
} from '@x-nurse/adapters';
import {
  AttemptLimits, BackendError, ContentEvents, CustomerSessions, CustomerSignUp, DeviceAlerts,
  DeviceAlertTick,
  DevicePush, GuideRecommendations, NutritionReminderRun, OperatorSignIn, ReadCache, SiteRefresh,
  type AuthPorts,
} from '@x-nurse/application';
import { contentGroups } from '@x-nurse/contracts';
import type { Sequelize } from 'sequelize';
import type ApiConfig from './api-config';
import CustomerGate from './customer-gate';
import type PublicNameGuard from './public-name-guard';

export type HttpFetch = (url: string, init: RequestInit) => Promise<Response>;

export type SharedServicesInput = {
  readonly config: ApiConfig;
  readonly database: Sequelize;
  readonly fetchImpl: HttpFetch;
  readonly nameGuard: PublicNameGuard | null;
  readonly trace?: RequestTrace | null;
};

/** The adapters and use cases that more than one module needs, made once (decision 0059). */
export default class SharedServices {
  readonly config: ApiConfig;

  readonly database: Sequelize;

  readonly fetchImpl: HttpFetch;

  readonly nameGuard: PublicNameGuard | null;

  /** Writes one record of the product in the log of the process, as JSON. */
  readonly writeLog: (record: object) => void;

  readonly clock: SystemClock;

  readonly mailer: SmtpMailer | MailpitMailer;

  readonly ports: AuthPorts;

  readonly limits: AttemptLimits;

  readonly signUp: CustomerSignUp;

  readonly sessions: CustomerSessions;

  readonly gate: CustomerGate;

  readonly operatorStore: PostgresOperatorStore;

  readonly operators: OperatorSignIn;

  readonly auditStore: PostgresAuditStore;

  readonly catalogStore: PostgresCatalogStore;

  readonly siteRefresh: SiteRefresh;

  /** The cache of the public reads, or null when this host has none (039/FR-008). */
  readonly readCache: ReadCache | null;

  readonly siteCaller: HttpSiteCaller;

  readonly #cacheStore: RedisCacheStore | null;

  readonly #trace: RequestTrace | null;

  readonly recommendations: GuideRecommendations;

  readonly vault: HealthFieldVault;

  readonly custody: LocalCustomerCustody | null;

  readonly fileStore: PostgresFileStore;

  readonly alertsStore: PostgresAlertsStore;

  readonly deviceAlertTick: DeviceAlertTick;

  /** The account of a customer access token, or null when it does not hold. */
  readonly readAccess: (token: string) => string | null;

  readonly saveAudit: (row: Parameters<PostgresAuditStore['audit']>[0]) => Promise<void>;

  constructor({
    config, database, fetchImpl, nameGuard, trace = null,
  }: SharedServicesInput) {
    this.#trace = trace;
    this.writeLog = (record) => {
      const line = JSON.stringify(record);
      if (trace) { trace.log(line); } else { process.stderr.write(`${line}\n`); }
    };
    this.config = config;
    this.database = database;
    this.fetchImpl = fetchImpl;
    this.nameGuard = nameGuard;
    const clock = new SystemClock();
    this.clock = clock;
    const plain = SharedServices.#mailer(config, fetchImpl);
    const mailer = trace?.service('mail', plain) ?? plain;
    this.mailer = mailer;
    this.ports = {
      store: new PostgresAuthStore(database),
      clock,
      ids: new UuidSource(),
      hasher: new ArgonHasher(),
      tokens: new RandomTokens(),
      access: new HmacAccessIssuer(config.accessTokenSecret, 'app'),
      mailer,
      links: {
        confirmation: (token) => `${config.appOrigin}/confirmar#${token}`,
        recovery: (token) => `${config.appOrigin}/recuperar-senha#${token}`,
        emailChange: (token) => `${config.appOrigin}/confirmar-email#${token}`,
      },
      // Operational records (002/FR-032) go to the process log as JSON; no secrets inside.
      logs: { write: this.writeLog },
      breached: bundledBreachedPasswords(),
      ...(config.google
        ? {
          google: new HttpGoogleIdTokenVerifier(
            config.google.clientId,
            config.google.tokenInfoUrl,
            fetchImpl as typeof fetch,
          ),
        }
        : {}),
    };
    const { ports } = this;
    this.limits = new AttemptLimits(
      new PostgresAttemptStore(database),
      clock,
      config.attemptLimitScale,
    );
    this.signUp = new CustomerSignUp(ports);
    this.sessions = new CustomerSessions(ports, this.signUp);
    this.readAccess = (token) => {
      const result = authorizeAccess(token, 'app', config.accessTokenSecret, clock.now());
      return result.status === 'authorized' ? result.accountId : null;
    };
    this.gate = new CustomerGate(this.sessions, this.readAccess);
    this.operatorStore = new PostgresOperatorStore(database);
    this.operators = new OperatorSignIn({
      store: this.operatorStore,
      box: new AesSecretBox(config.operatorSecretKey),
      clock,
      hasher: ports.hasher,
      tokens: ports.tokens,
      hmacSha1: nodeHmacSha1,
      mailer,
    });
    this.auditStore = new PostgresAuditStore(database);
    this.saveAudit = (row) => this.auditStore.audit(row);
    this.catalogStore = new PostgresCatalogStore(database);
    this.#cacheStore = config.readCache ? RedisCacheStore.open(config.readCache.url) : null;
    this.readCache = this.#cacheStore && config.readCache
      ? new ReadCache(this.#cacheStore, config.readCache) : null;
    this.siteCaller = new HttpSiteCaller(
      fetchImpl,
      config.siteInternalOrigins,
      config.siteRefreshSecrets,
      undefined,
      contentGroups,
    );
    // The signed site refresh between a public-content write and its confirmation (002/FR-024):
    // one call to each instance of the site, and a retry queue the sweep drains as app_job.
    this.siteRefresh = new SiteRefresh(
      new PostgresSiteRefreshQueue(database, 'app_operator', ports.ids),
      // The cache of the reads first: the site makes its pages from them (039/FR-007).
      new ContentEvents([
        { contentChanged: async (scope) => { await this.readCache?.clear([scope]); } },
        { contentChanged: (scope) => this.siteCaller.call(scope) },
      ]),
      clock,
      new PostgresScheduledNews(database),
    );
    this.recommendations = new GuideRecommendations(
      new PostgresRecommendationStore(database),
      ports.ids,
    );
    // One health-field key ring seals every health field at rest (002/T-114, decision 0012).
    this.vault = new HealthFieldVault(config.healthFieldKeys);
    this.custody = config.lakeCustomerRoot
      ? new LocalCustomerCustody(config.lakeCustomerRoot) : null;
    // Files are sealed in Postgres (decision 0025).
    this.fileStore = new PostgresFileStore(database, this.vault);
    // Device alerts (001/FR-025, FR-047; 002/FR-011): the feed derives on read, the preference
    // gates the tick, and without VAPID keys the sender is null — the feature stays off.
    this.alertsStore = new PostgresAlertsStore(database);
    const pushSender = config.pushVapid === null
      ? null : this.watched(new WebPushSender(config.pushVapid));
    this.deviceAlertTick = new DeviceAlertTick([
      new DeviceAlerts({
        store: this.alertsStore,
        sender: pushSender,
        clock,
        payload: { title: 'Lembrete de dose', body: 'Uma dose do grupo está na janela.' },
      }),
      new NutritionReminderRun({
        store: new PostgresReminderStore(database),
        push: new DevicePush(this.alertsStore, pushSender),
        clock,
        messages: {
          meal: { title: 'Hora da refeição', body: 'Abra o diário e registre.', topic: 'meal' },
          water: { title: 'Hora da água', body: 'Abra o dia e some o que beber.', topic: 'water' },
        },
      }),
    ]);
  }

  /** A service outside this server. Its failures are kept even when the product goes on (038). */
  watched<Service extends object>(service: Service): Service {
    return this.#trace?.service('call', service) ?? service;
  }

  /** Keeps an error that ends here, because no answer tells of it (038/FR-009). */
  readonly report = (error: unknown): void => {
    if (this.#trace) {
      this.#trace.fail(error, 'work');
    } else {
      process.stderr.write(`work failed ${BackendError.describe(error).code}\n`);
    }
  };

  /** Closes what is not the database. */
  close(): void {
    this.#cacheStore?.close();
  }

  /** The SMTP queue or Mailpit. Never both. */
  static #mailer(config: ApiConfig, fetchImpl: HttpFetch): SmtpMailer | MailpitMailer {
    if (config.mail.mode === 'smtp') {
      return new SmtpMailer(
        config.mail.from,
        SmtpMailer.transport(config.mail.host, config.mail.port),
      );
    }
    return new MailpitMailer(config.mail.url, config.mail.from, fetchImpl);
  }
}
