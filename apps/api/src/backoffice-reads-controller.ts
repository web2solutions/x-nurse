import type {
  AccountSearch, AccountSummary, AccountSupport, AccountSupportResult, DashboardSummary,
  DomainBi, GroupMembers, OperatorContext, OperatorSignIn,
} from '@x-nurse/application';
import { accountQueryMaxLength } from '@x-nurse/application';
import { addressOf, type ApiRequest, type ApiResponse } from './router';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;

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

  readonly #bi: DomainBi;

  readonly #operators: OperatorSignIn;

  readonly #support: AccountSupport;

  readonly #groupMembers: GroupMembers;

  constructor(
    accounts: AccountSearch,
    dashboard: DashboardSummary,
    operators: OperatorSignIn,
    support: AccountSupport,
    groupMembers: GroupMembers,
    bi: DomainBi,
  ) {
    this.#accounts = accounts;
    this.#dashboard = dashboard;
    this.#bi = bi;
    this.#operators = operators;
    this.#support = support;
    this.#groupMembers = groupMembers;
  }

  /** POST /v1/admin/accounts/:id/resend-confirmation (003/FR-014). */
  async resendConfirmation(request: ApiRequest): Promise<ApiResponse> {
    return this.#supportMail(
      request,
      (operator, id) => this.#support.resendConfirmation(operator, id),
    );
  }

  /** POST /v1/admin/accounts/:id/send-recovery (003/FR-014); no password ever travels here. */
  async sendRecovery(request: ApiRequest): Promise<ApiResponse> {
    return this.#supportMail(request, (operator, id) => this.#support.sendRecovery(operator, id));
  }

  async #supportMail(
    request: ApiRequest,
    work: (operator: OperatorContext, id: string) => Promise<AccountSupportResult>,
  ): Promise<ApiResponse> {
    const id = request.params?.id ?? '';
    if (!uuid.test(id)) {
      return fail(404, 'not_found');
    }
    return this.#operator(request, async (operator) => {
      const result = await work(operator, id);
      switch (result.status) {
        case 'sent':
          return { status: 200, body: { mailSent: result.mailSent } };
        case 'denied':
          return fail(403, 'role_denied');
        case 'not_found':
          return fail(404, 'not_found');
        default:
          return fail(409, result.code);
      }
    });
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

  /** GET /v1/admin/accounts/:id/members — the group's members for a deletion request (FR-013). */
  async accountMembers(request: ApiRequest): Promise<ApiResponse> {
    const id = request.params?.id ?? '';
    if (!uuid.test(id)) {
      return fail(404, 'not_found');
    }
    return this.#operator(request, async (operator) => {
      const result = await this.#groupMembers.list(operator, id);
      if (result.status === 'denied') {
        return fail(403, 'role_denied');
      }
      if (result.status === 'not_found') {
        return fail(404, 'not_found');
      }
      return { status: 200, body: { members: result.value.members } };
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

  /** GET /v1/admin/bi/nutrition — diary use of catalog foods (009/FR-020). */
  async nutritionBi(request: ApiRequest): Promise<ApiResponse> {
    return this.#biAnswer(request, (operator) => this.#bi.nutrition(operator));
  }

  /** GET /v1/admin/bi/pharmacology — stock and dose-state counts (009/FR-020). */
  async pharmacologyBi(request: ApiRequest): Promise<ApiResponse> {
    return this.#biAnswer(request, (operator) => this.#bi.pharmacology(operator));
  }

  /** GET /v1/admin/bi/sports — session and set counts (009/FR-020). */
  async sportsBi(request: ApiRequest): Promise<ApiResponse> {
    return this.#biAnswer(request, (operator) => this.#bi.sports(operator));
  }

  /** GET /v1/admin/bi/harm — stock without steroid or SARM (009/FR-020). */
  async harmBi(request: ApiRequest): Promise<ApiResponse> {
    return this.#biAnswer(request, (operator) => this.#bi.harm(operator));
  }

  async #biAnswer(
    request: ApiRequest,
    load: (operator: OperatorContext) => Promise<{ status: 'denied' } | { status: 'ok'; value: unknown }>,
  ): Promise<ApiResponse> {
    return this.#operator(request, async (operator) => {
      const result = await load(operator);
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
    if (session) request.identify?.(session.id);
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
