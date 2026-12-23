import type { CustomerSessions, GroupExport } from '@x-nurse/application';
import { groupExportRequestSchema } from '@x-nurse/contracts';
import CustomerGate from './customer-gate';
import type { ApiRequest, ApiResponse } from './router';

const fail = (status: number, code: string): ApiResponse => ({
  status, body: { code, fields: [] },
});

/** Group export routes (002/FR-031, AC-031.1). */
export default class GroupExportController {
  readonly #export: GroupExport;

  readonly #sessions: CustomerSessions;

  readonly #gate: CustomerGate;

  constructor(groupExport: GroupExport, sessions: CustomerSessions, gate: CustomerGate) {
    this.#export = groupExport;
    this.#sessions = sessions;
    this.#gate = gate;
  }

  request(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => {
      const parsed = groupExportRequestSchema.safeParse(request.body);
      if (!parsed.success) {
        return fail(400, 'validation_failed');
      }
      if (await this.#sessions.confirmSensitive(customer.accountId, parsed.data) !== 'ok') {
        return fail(403, 'reauth_failed');
      }
      const issued = await this.#export.request(customer.accountId, customer.groupId);
      return {
        status: 201,
        body: { token: issued.token, expiresAt: issued.expiresAt.toISOString() },
      };
    });
  }

  download(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => {
      const payload = await this.#export.download(
        request.params?.token ?? '',
        customer.groupId,
        customer.accountId,
      );
      if (!payload) {
        return fail(404, 'not_found');
      }
      return { status: 200, body: payload };
    });
  }
}
