import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  BreachedPasswordFile,
  ConfirmationOutbox,
  createSequelize,
  CustomerConnection,
  DatabaseRole,
  hashPassword,
  PostgresCustomerStore,
  signAccessToken,
  verifyPassword,
} from '@x-nurse/adapters';
import {
  AttemptLimit,
  PasswordPolicy,
  RegisterCustomer,
  SignInCustomer,
} from '@x-nurse/application';
import { AccessTokenSecret, ApiDatabaseUrl, WebOrigin } from './api-config';
import { CustomerHttp } from './customer-http';

const customerAttemptLimit = 10;

function customerDependencies(
  store: PostgresCustomerStore,
  mailer: ConfirmationOutbox,
  secret: string,
) {
  return {
    store,
    clock: { now: () => new Date() },
    ids: { next: () => randomUUID() },
    hashPassword,
    verifyPassword,
    hashToken: (token: string) => createHash('sha256').update(token).digest('hex'),
    newToken: () => randomBytes(32).toString('base64url'),
    signAccess: (accountId: string, groupId: string, expiresAt: Date) => {
      if (groupId.length === 0) {
        throw new Error('Group id is required');
      }
      return signAccessToken({
        accountId,
        audience: 'app',
        expiresAt,
        secret,
      });
    },
    mailer,
    google: {
      verify: async () => null,
    },
    links: {
      confirmation: (token: string) => `/confirmar?token=${token}`,
      recovery: (token: string) => `/recuperar?token=${token}`,
    },
  };
}

export default class CustomerRuntime {
  readonly http: CustomerHttp;

  readonly origin: string;

  private readonly closeDatabase: () => Promise<void>;

  private constructor(
    http: CustomerHttp,
    origin: string,
    closeDatabase: () => Promise<void>,
  ) {
    this.http = http;
    this.origin = origin;
    this.closeDatabase = closeDatabase;
  }

  static async open(env: NodeJS.ProcessEnv): Promise<CustomerRuntime> {
    const database = new ApiDatabaseUrl(env.DATABASE_URL);
    const secret = new AccessTokenSecret(env.ACCESS_TOKEN_SECRET);
    const origin = new WebOrigin(env.WEB_ORIGIN);
    const sequelize = createSequelize(database.href);
    sequelize.addHook('afterConnect', (connection: unknown) => {
      if (!connection || typeof connection !== 'object' || !('query' in connection)) {
        throw new Error('Database connection is missing');
      }
      const { query } = connection;
      if (typeof query !== 'function') {
        throw new Error('Database connection is missing');
      }
      return query.call(connection, "SET statement_timeout = '5s'");
    });
    await sequelize.authenticate();
    await new DatabaseRole(sequelize).assertCustomerRole();
    const connection = new CustomerConnection(sequelize);
    const store = new PostgresCustomerStore(connection);
    const mailer = new ConfirmationOutbox(connection);
    const passwords = new PasswordPolicy(new BreachedPasswordFile(fileURLToPath(
      new URL('../../../packages/adapters/data/breached-passwords.txt', import.meta.url),
    )));
    const deps = customerDependencies(store, mailer, secret.value);
    const http = new CustomerHttp(
      new RegisterCustomer(deps, store, passwords),
      new SignInCustomer(deps, store),
      new AttemptLimit(customerAttemptLimit),
    );
    return new CustomerRuntime(http, origin.value, () => sequelize.close());
  }

  async close(): Promise<void> {
    await this.closeDatabase();
  }
}
