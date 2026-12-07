import {
  AesSecretBox, ApiLogin, ArgonHasher, authorizeAccess, createSequelize, DatabaseHealth,
  HmacAccessIssuer,
  MailpitMailer, PostgresAttemptStore, PostgresAuditStore, PostgresAuthStore, PostgresCatalogStore,
  PostgresInventoryStore, PostgresOperatorStore, PostgresScheduleStore, RandomTokens, SystemClock,
  UuidSource,
} from '@x-nurse/adapters';
import {
  AttemptLimits, AuditQuery, CatalogEditor, CustomerRecovery, CustomerSessions, CustomerSignUp,
  DoseSchedule, InventoryKeeper, OperatorSignIn,
  type AuthPorts,
} from '@x-nurse/application';
import {
  adminAuthPaths, appAuthPaths, auditPaths, catalogPaths, inventoryPaths, schedulePaths,
} from '@x-nurse/contracts';
import type { Sequelize } from 'sequelize';
import ApiConfig, { type Env } from './api-config';
import ApiServer from './api-server';
import AdminAuthController from './admin-auth-controller';
import AuditController from './audit-controller';
import AuthController from './auth-controller';
import CatalogController from './catalog-controller';
import HealthController from './health-controller';
import CustomerGate from './customer-gate';
import InventoryController from './inventory-controller';
import ScheduleController from './schedule-controller';
import Router from './router';

export type OpenDatabase = (url: string) => Sequelize;

export type HttpFetch = (url: string, init: RequestInit) => Promise<Response>;

/** Composition root: the only place that wires adapters to controllers. */
export default class Container {
  readonly config: ApiConfig;

  readonly sequelize: Sequelize;

  readonly router: Router;

  constructor(env: Env, open: OpenDatabase = createSequelize, fetchImpl: HttpFetch = fetch) {
    this.config = new ApiConfig(env);
    this.sequelize = open(this.config.databaseUrl);
    const { config } = this;
    const health = new HealthController(new DatabaseHealth(this.sequelize));
    const clock = new SystemClock();
    const ports: AuthPorts = {
      store: new PostgresAuthStore(this.sequelize),
      clock,
      ids: new UuidSource(),
      hasher: new ArgonHasher(),
      tokens: new RandomTokens(),
      access: new HmacAccessIssuer(config.accessTokenSecret, 'app'),
      mailer: new MailpitMailer(config.mailpitUrl, config.mailFrom, fetchImpl),
      links: {
        confirmation: (token) => `${config.appOrigin}/confirmar#${token}`,
        recovery: (token) => `${config.appOrigin}/recuperar-senha#${token}`,
      },
      // Operational records (002/FR-032) go to the process log as JSON; no secrets inside.
      logs: { write: (record) => process.stderr.write(`${JSON.stringify(record)}\n`) },
    };
    const limits = new AttemptLimits(new PostgresAttemptStore(this.sequelize), clock);
    const signUp = new CustomerSignUp(ports);
    const sessions = new CustomerSessions(ports, signUp);
    const recovery = new CustomerRecovery(ports);
    const readAccess = (token: string) => {
      const result = authorizeAccess(token, 'app', config.accessTokenSecret, clock.now());
      return result.status === 'authorized' ? result.accountId : null;
    };
    const auth = new AuthController(signUp, sessions, recovery, readAccess, limits);
    const operators = new OperatorSignIn({
      store: new PostgresOperatorStore(this.sequelize),
      box: new AesSecretBox(config.operatorSecretKey),
      clock,
      hasher: ports.hasher,
      tokens: ports.tokens,
    });
    const admin = new AdminAuthController(operators, limits);
    const catalogStore = new PostgresCatalogStore(this.sequelize);
    const catalog = new CatalogController(
      new CatalogEditor(catalogStore, clock, ports.ids),
      operators,
      catalogStore.publicView(),
    );
    const gate = new CustomerGate(sessions, readAccess);
    const inventoryStore = new PostgresInventoryStore(this.sequelize);
    const scheduleStore = new PostgresScheduleStore(this.sequelize);
    const inventory = new InventoryController(
      new InventoryKeeper(
        inventoryStore,
        catalogStore.publicView(),
        clock,
        ports.ids,
        scheduleStore,
      ),
      gate,
    );
    const schedule = new ScheduleController(
      new DoseSchedule(scheduleStore, inventoryStore, clock, ports.ids),
      gate,
    );
    const audit = new AuditController(
      new AuditQuery(new PostgresAuditStore(this.sequelize), clock),
      operators,
    );
    this.router = new Router()
      .add('GET', '/v1/health', () => health.get())
      .add('POST', appAuthPaths.signUp, (request) => auth.signUp(request))
      .add('POST', appAuthPaths.confirm, (request) => auth.confirm(request))
      .add('POST', appAuthPaths.signIn, (request) => auth.signIn(request))
      .add('POST', appAuthPaths.renew, (request) => auth.renew(request))
      .add('POST', appAuthPaths.signOut, (request) => auth.signOut(request))
      .add('POST', appAuthPaths.forgotPassword, (request) => auth.forgotPassword(request))
      .add('POST', appAuthPaths.resetPassword, (request) => auth.resetPassword(request))
      .add('GET', appAuthPaths.me, (request) => auth.me(request))
      .add('POST', adminAuthPaths.signIn, (request) => admin.signIn(request))
      .add('POST', adminAuthPaths.enroll, (request) => admin.enroll(request))
      .add('POST', adminAuthPaths.signOut, (request) => admin.signOut(request))
      .add('GET', adminAuthPaths.me, (request) => admin.me(request))
      .add('GET', catalogPaths.adminCategories, (request) => catalog.categories(request))
      .add('POST', catalogPaths.adminCategories, (request) => catalog.createCategory(request))
      .add('GET', catalogPaths.adminProducts, (request) => catalog.products(request))
      .add('POST', catalogPaths.adminProducts, (request) => catalog.create(request))
      .add('GET', catalogPaths.adminProduct, (request) => catalog.product(request))
      .add('PUT', catalogPaths.adminProduct, (request) => catalog.update(request))
      .add('POST', catalogPaths.adminPublish, (request) => catalog.publish(request))
      .add('POST', catalogPaths.adminArchive, (request) => catalog.archive(request))
      .add('GET', catalogPaths.publicProducts, (request) => catalog.publicProducts(request))
      .add('GET', catalogPaths.publicProduct, (request) => catalog.publicProduct(request))
      .add('GET', catalogPaths.publicCategories, () => catalog.publicCategories())
      .add('GET', inventoryPaths.items, (request) => inventory.list(request, false))
      .add('GET', inventoryPaths.archive, (request) => inventory.list(request, true))
      .add('POST', inventoryPaths.items, (request) => inventory.add(request))
      .add('POST', inventoryPaths.reconstitute, (request) => inventory.reconstitute(request))
      .add('POST', inventoryPaths.open, (request) => inventory.open(request))
      .add('POST', inventoryPaths.use, (request) => inventory.use(request))
      .add('POST', inventoryPaths.finish, (request) => inventory.finish(request))
      .add('GET', schedulePaths.protocols, (request) => schedule.protocols(request))
      .add('POST', schedulePaths.protocols, (request) => schedule.create(request))
      .add('PATCH', schedulePaths.protocol, (request) => schedule.edit(request))
      .add('POST', schedulePaths.pause, (request) => schedule.setState(request, 'pause'))
      .add('POST', schedulePaths.resume, (request) => schedule.setState(request, 'resume'))
      .add('POST', schedulePaths.complete, (request) => schedule.setState(request, 'complete'))
      .add('GET', schedulePaths.today, (request) => schedule.today(request))
      .add('POST', schedulePaths.batch, (request) => schedule.batch(request))
      .add('PATCH', schedulePaths.dose, (request) => schedule.editDose(request))
      .add('POST', schedulePaths.confirm, (request) => schedule.decide(request, 'confirm'))
      .add('POST', schedulePaths.reject, (request) => schedule.decide(request, 'reject'))
      .add('POST', schedulePaths.undo, (request) => schedule.decide(request, 'undo'))
      .add('GET', auditPaths.adminAudit, (request) => audit.entries(request))
      .add('GET', auditPaths.adminAuditExport, (request) => audit.export(request));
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
