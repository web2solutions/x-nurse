import {
  AesSecretBox, ApiLogin, ArgonHasher, authorizeAccess, createSequelize, DatabaseHealth,
  HmacAccessIssuer,
  MailpitMailer, PostgresAttemptStore, PostgresAuthStore, PostgresOperatorStore, RandomTokens,
  SystemClock, UuidSource,
} from '@x-nurse/adapters';
import {
  AttemptLimits, CustomerSessions, CustomerSignUp, OperatorSignIn, type AuthPorts,
} from '@x-nurse/application';
import { adminAuthPaths, appAuthPaths } from '@x-nurse/contracts';
import type { Sequelize } from 'sequelize';
import ApiConfig, { type Env } from './api-config';
import ApiServer from './api-server';
import AdminAuthController from './admin-auth-controller';
import AuthController from './auth-controller';
import HealthController from './health-controller';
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
      links: { confirmation: (token) => `${config.appOrigin}/confirmar#${token}` },
    };
    const limits = new AttemptLimits(new PostgresAttemptStore(this.sequelize), clock);
    const signUp = new CustomerSignUp(ports);
    const auth = new AuthController(signUp, new CustomerSessions(ports, signUp), (token) => {
      const result = authorizeAccess(token, 'app', config.accessTokenSecret, clock.now());
      return result.status === 'authorized' ? result.accountId : null;
    }, limits);
    const admin = new AdminAuthController(new OperatorSignIn({
      store: new PostgresOperatorStore(this.sequelize),
      box: new AesSecretBox(config.operatorSecretKey),
      clock,
      hasher: ports.hasher,
      tokens: ports.tokens,
    }), limits);
    this.router = new Router()
      .add('GET', '/v1/health', () => health.get())
      .add('POST', appAuthPaths.signUp, (request) => auth.signUp(request))
      .add('POST', appAuthPaths.confirm, (request) => auth.confirm(request))
      .add('POST', appAuthPaths.signIn, (request) => auth.signIn(request))
      .add('POST', appAuthPaths.renew, (request) => auth.renew(request))
      .add('POST', appAuthPaths.signOut, (request) => auth.signOut(request))
      .add('GET', appAuthPaths.me, (request) => auth.me(request))
      .add('POST', adminAuthPaths.signIn, (request) => admin.signIn(request))
      .add('POST', adminAuthPaths.enroll, (request) => admin.enroll(request))
      .add('POST', adminAuthPaths.signOut, (request) => admin.signOut(request))
      .add('GET', adminAuthPaths.me, (request) => admin.me(request));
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
