import {
  describe, expect, it,
} from 'vitest';
import type { AccountSearch, DashboardSummary, OperatorSignIn } from '@x-nurse/application';
import type { ApiRequest } from './router';
import BackofficeReadsController from './backoffice-reads-controller';

const request: ApiRequest = {
  method: 'GET',
  path: '/v1/admin/dashboard',
  query: new URLSearchParams(),
  headers: { authorization: 'Bearer t' },
  body: undefined,
};

/** The session lookup every controller depends on, resolved to a signed-in support operator. */
const operators = {
  session: async () => ({ id: 'op-1', email: 'agent@example.com', roles: ['support'] }),
} as unknown as OperatorSignIn;

describe('backoffice reads controller (003/FR-011, FR-021)', () => {
  it('maps a denied dashboard use case to 403 without touching personal data', async () => {
    const controller = new BackofficeReadsController(
      { search: async () => ({ status: 'denied' }) } as unknown as AccountSearch,
      { summarize: async () => ({ status: 'denied' }) } as unknown as DashboardSummary,
      operators,
    );
    const answer = await controller.dashboard(request);
    expect(answer).toEqual({ status: 403, body: { code: 'role_denied', fields: [] } });
  });
});
