import {
  AesSecretBox, ArgonHasher, authorizeAccess, bundledBreachedPasswords, DiscardMailer,
  HealthFieldVault, HmacAccessIssuer, HttpGoogleIdTokenVerifier, HttpSiteCaller, MailpitMailer,
  nodeHmacSha1, PostgresAlertsStore, PostgresAttemptStore, PostgresAuditStore, PostgresAuthStore,
  PostgresCatalogStore, PostgresFileStore, PostgresOperatorStore, PostgresRecommendationStore,
  PostgresReminderStore, PostgresSiteRefreshQueue, RandomTokens, SmtpMailer, SystemClock,
  UuidSource, WebPushSender,
} from '@x-nurse/adapters';
import {
  AttemptLimits, CustomerSessions, CustomerSignUp, DeviceAlerts, DeviceAlertTick, DevicePush,
  GuideRecommendations, NutritionReminderRun, OperatorSignIn, SiteRefresh, type AuthPorts,
} from '@x-nurse/application';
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
};

/** The adapters and use cases that more than one module needs, made once (decision 0059). */
export default class SharedServices {
  readonly config: ApiConfig;

  readonly database: Sequelize;

  readonly fetchImpl: HttpFetch;

  readonly nameGuard: PublicNameGuard | null;

  readonly clock: SystemClock;

  readonly mailer: SmtpMailer | MailpitMailer | DiscardMailer;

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

  readonly recommendations: GuideRecommendations;

  readonly vault: HealthFieldVault;

  readonly fileStore: PostgresFileStore;

  readonly alertsStore: PostgresAlertsStore;

  readonly deviceAlertTick: DeviceAlertTick;

  /** The account of a customer access token, or null when it does not hold. */
  readonly readAccess: (token: string) => string | null;

  readonly saveAudit: (row: Parameters<PostgresAuditStore['audit']>[0]) => Promise<void>;

  constructor({
    config, database, fetchImpl, nameGuard,
  }: SharedServicesInput) {
    this.config = config;
    this.database = database;
    this.fetchImpl = fetchImpl;
    this.nameGuard = nameGuard;
    const clock = new SystemClock();
    this.clock = clock;
    const mailer = SharedServices.#mailer(config, fetchImpl);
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
      logs: { write: (record) => process.stderr.write(`${JSON.stringify(record)}\n`) },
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
      secondFactor: config.mail.mode !== 'preview',
      mailer,
    });
    this.auditStore = new PostgresAuditStore(database);
    this.saveAudit = (row) => this.auditStore.audit(row);
    this.catalogStore = new PostgresCatalogStore(database);
    // The signed site refresh between a public-content write and its confirmation (002/FR-024):
    // one call to the site, and a retry queue the sweep drains as app_job.
    this.siteRefresh = new SiteRefresh(
      new PostgresSiteRefreshQueue(database, 'app_operator', ports.ids),
      new HttpSiteCaller(
        fetchImpl,
        `${config.siteInternalOrigin}/internal/refresh`,
        config.siteRefreshSecrets,
      ),
      clock,
    );
    this.recommendations = new GuideRecommendations(
      new PostgresRecommendationStore(database),
      ports.ids,
    );
    // One health-field key ring seals every health field at rest (002/T-114, decision 0012).
    this.vault = new HealthFieldVault(config.healthFieldKeys);
    // Files are sealed in Postgres (decision 0025).
    this.fileStore = new PostgresFileStore(database, this.vault);
    // Device alerts (001/FR-025, FR-047; 002/FR-011): the feed derives on read, the preference
    // gates the tick, and without VAPID keys the sender is null — the feature stays off.
    this.alertsStore = new PostgresAlertsStore(database);
    const pushSender = config.pushVapid === null ? null : new WebPushSender(config.pushVapid);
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

  /** The SMTP queue, Mailpit, or the preview discard. Never more than one. */
  static #mailer(
    config: ApiConfig,
    fetchImpl: HttpFetch,
  ): SmtpMailer | MailpitMailer | DiscardMailer {
    if (config.mail.mode === 'smtp') {
      return new SmtpMailer(
        config.mail.from,
        SmtpMailer.transport(config.mail.host, config.mail.port),
      );
    }
    if (config.mail.mode === 'preview') {
      return new DiscardMailer(config.mail.from);
    }
    return new MailpitMailer(config.mail.url, config.mail.from, fetchImpl);
  }
}
