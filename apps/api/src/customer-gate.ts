import type { CustomerContext, CustomerSessions } from '@x-nurse/application';
import type { AccessReader } from './auth-controller';
import type { ApiRequest, ApiResponse } from './router';

/**
 * Resolves the customer behind a bearer access credential. The confirmed account's group scopes
 * every call that follows; row-level security enforces it in the database.
 */
export default class CustomerGate {
  readonly #sessions: CustomerSessions;

  readonly #readAccess: AccessReader;

  constructor(sessions: CustomerSessions, readAccess: AccessReader) {
    this.#sessions = sessions;
    this.#readAccess = readAccess;
  }

  /**
   * Runs the work for the signed-in customer, or answers 401 unauthorized. A route is for the
   * group's owner unless it opens itself to `member`; any other member gets 403 owner_only
   * (decision 0011).
   */
  async run(
    request: ApiRequest,
    work: (customer: CustomerContext) => Promise<ApiResponse>,
    access: 'owner' | 'member' = 'owner',
  ): Promise<ApiResponse> {
    const header = request.headers.authorization ?? '';
    const accountId = header.startsWith('Bearer ') ? this.#readAccess(header.slice(7)) : null;
    const customer = accountId ? await this.#sessions.customer(accountId) : null;
    if (!customer) {
      return { status: 401, body: { code: 'unauthorized', fields: [] } };
    }
    if (accountId) request.identify?.(accountId);
    if (access === 'owner' && customer.role !== 'owner') {
      return { status: 403, body: { code: 'owner_only', fields: [] } };
    }
    return work(customer);
  }

  /** The distinct field paths of a validation failure. */
  static fields(issues: { path: PropertyKey[] }[]): string[] {
    return [...new Set(issues.map((issue) => issue.path.map(String).join('.')))];
  }
}
