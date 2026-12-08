import type {
  AccountSearch, AccountSummary, DashboardSummary, OperatorContext, OperatorSignIn,
} from '@x-nurse/application';
import { accountQueryMaxLength } from '@x-nurse/application';
import { addressOf, type ApiRequest, type ApiResponse } from './router';

const fail = (status: number, code: string, fields: string[] = []): ApiResponse => ({
  status, body: { code, fields },
});

/**
 * Support reads (003/FR-011, FR-021; XNU-94): the account search for support and super admin
 * and the aggregate dashboard for every operator role. The use cases pass the role gate; the
 * controller only parses, serializes, and maps refusals.
 */
export default class BackofficeReadsController {
  readonly #accounts: AccountSearch;

  readonly #dashboard: DashboardSummary;

  readonly #operators: OperatorSignIn;

  constructor(
    accounts: AccountSearch,
    dashboard: DashboardSummary,
    operators: OperatorSignIn,
  ) {
    this.#accounts = accounts;
    this.#dashboard = dashboard;
    this.#operators = operators;
  }

  /** GET /v1/admin/accounts?q= — e-mail or identifier; an empty query lists the newest. */
  async accounts(request: ApiRequest): Promise<ApiResponse> {
    const query = request.query.get('q')?.trim() ?? '';
    if (query.length > accountQueryMaxLength) {
      return fail(400, 'validation_failed', ['q']);
    }
    return this.#operator(request, async (operator) => {
      const result = await this.#accounts.search(operator, query);
      if (result.status === 'denied') {
        return fail(403, 'role_denied');
      }
      return {
        status: 200,
        body: {
          accounts: result.value.accounts.map(BackofficeReadsController.#account),
          total: result.value.total,
        },
      };
    });
  }

  /** GET /v1/admin/dashboard — aggregate numbers, no personal data (AC-021.1). */
  async dashboard(request: ApiRequest): Promise<ApiResponse> {
    return this.#operator(request, async (operator) => {
      const result = await this.#dashboard.summarize(operator);
      if (result.status === 'denied') {
        return fail(403, 'role_denied');
      }
      return { status: 200, body: result.value };
    });
  }

  async #operator(
    request: ApiRequest,
    work: (operator: OperatorContext) => Promise<ApiResponse>,
  ): Promise<ApiResponse> {
    const header = request.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    const session = token ? await this.#operators.session(token) : null;
    if (!session) {
      return fail(401, 'session_ended');
    }
    const origin = `${addressOf(request)} ${(request.headers['user-agent'] ?? '').slice(0, 120)}`.trim();
    return work({ operatorId: session.id, roles: session.roles, origin });
  }

  static #account(account: AccountSummary): unknown {
    return {
      ...account,
      createdAt: account.createdAt.toISOString(),
      lastAccess: account.lastAccess === null ? null : account.lastAccess.toISOString(),
    };
  }
}
