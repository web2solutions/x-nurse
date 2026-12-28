import {
  describe, expect, it,
} from 'bun:test';
import type {
  AccountSearch, AccountSupport, AccountSupportResult, DashboardSummary, GroupMembers,
  GroupMembersResult, OperatorSignIn,
} from '@x-nurse/application';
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
      {} as AccountSupport,
      { list: async () => ({ status: 'denied' }) } as unknown as GroupMembers,
      {} as never,
    );
    const answer = await controller.dashboard(request);
    expect(answer).toEqual({ status: 403, body: { code: 'role_denied', fields: [] } });
  });

  it('maps every support mail outcome (003/FR-014)', async () => {
    const answers: AccountSupportResult[] = [
      { status: 'sent', mailSent: false },
      { status: 'denied' },
      { status: 'not_found' },
      { status: 'conflict', code: 'already_confirmed' },
    ];
    const support = {
      resendConfirmation: async () => answers.shift()!,
      sendRecovery: async () => answers.shift()!,
    } as unknown as AccountSupport;
    const controller = new BackofficeReadsController(
      {} as AccountSearch,
      {} as DashboardSummary,
      operators,
      support,
      { list: async () => ({ status: 'denied' }) } as unknown as GroupMembers,
      {} as never,
    );
    const at = (id: string): ApiRequest => ({ ...request, method: 'POST', params: { id } });
    const id = '00000000-0000-4000-8000-000000000001';
    expect(await controller.resendConfirmation(at(id)))
      .toEqual({ status: 200, body: { mailSent: false } });
    expect((await controller.sendRecovery(at(id))).status).toBe(403);
    expect((await controller.resendConfirmation(at(id))).status).toBe(404);
    expect(await controller.sendRecovery(at(id)))
      .toEqual({ status: 409, body: { code: 'already_confirmed', fields: [] } });
    expect((await controller.sendRecovery(at('nope'))).status).toBe(404);
  });

  it('maps the group members read for a deletion request (003/FR-013, XNU-153)', async () => {
    const answers: GroupMembersResult[] = [
      {
        status: 'ok',
        value: { members: [{ memberId: 'member-1', name: 'Ana', accountId: null }] },
      },
      { status: 'denied' },
      { status: 'not_found' },
    ];
    const members = { list: async () => answers.shift()! } as unknown as GroupMembers;
    const controller = new BackofficeReadsController(
      {} as AccountSearch,
      {} as DashboardSummary,
      operators,
      {} as AccountSupport,
      members,
      {} as never,
    );
    const at = (id: string): ApiRequest => ({ ...request, params: { id } });
    const id = '00000000-0000-4000-8000-000000000001';
    expect(await controller.accountMembers(at(id)))
      .toEqual({ status: 200, body: { members: [{ memberId: 'member-1', name: 'Ana', accountId: null }] } });
    expect((await controller.accountMembers(at(id))).status).toBe(403);
    expect((await controller.accountMembers(at(id))).status).toBe(404);
    expect((await controller.accountMembers(at('nope'))).status).toBe(404);
  });
});
