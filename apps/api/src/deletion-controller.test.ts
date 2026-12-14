import { describe, expect, it } from 'bun:test';
import type {
  AttemptLimits, DeletionRequest, DeletionRequests, OperatorSignIn,
} from '@x-nurse/application';
import DeletionController from './deletion-controller';
import type { ApiRequest } from './router';

const operators = {
  session: async (token: string) => (token === 't'
    ? { id: 'op-1', email: 'agent@example.com', roles: ['support'] }
    : null),
} as unknown as OperatorSignIn;
const open = { allow: async () => true } as unknown as AttemptLimits;
const id = '00000000-0000-4000-8000-000000000001';
const sample: DeletionRequest = {
  id,
  accountId: id,
  accountEmail: 'ana@example.com',
  memberId: null,
  memberName: null,
  state: 'pending_confirmation',
  reason: 'motivo bem longo',
  requestedVia: 'support',
  requestedByOperator: 'op-1',
  requestedByOperatorEmail: 'agent@example.com',
  requestedAt: new Date('2026-12-11T10:00:00Z'),
  expiresAt: new Date('2026-12-18T10:00:00Z'),
  confirmedAt: null,
  closedAt: null,
};
const at = (body: unknown = undefined, params: Record<string, string> = { id }, token = 't'): ApiRequest => ({
  method: 'POST',
  path: '/',
  query: new URLSearchParams(),
  headers: { authorization: `Bearer ${token}`, 'x-forwarded-for': '1.2.3.4' },
  body,
  params,
});

describe('deletion controller (003/FR-013)', () => {
  it('serializes list, request, cancel, complete and the account confirmation', async () => {
    const deletions = {
      list: async () => ({ status: 'ok', requests: [sample] }),
      request: async () => ({ status: 'ok', request: sample, mailSent: true }),
      cancel: async () => ({ status: 'ok', request: { ...sample, state: 'cancelled' } }),
      complete: async () => ({ status: 'ok', request: { ...sample, state: 'completed', confirmedAt: sample.requestedAt } }),
      confirm: async (token: string) => (token === 'a'.repeat(20) ? 'confirmed' : 'rejected'),
    } as unknown as DeletionRequests;
    const controller = new DeletionController(deletions, operators, open);
    const listed = await controller.list(at());
    expect(listed).toMatchObject({ status: 200, body: { requests: [{ requestedAt: '2026-12-11T10:00:00.000Z', confirmedAt: null }] } });
    expect((await controller.request(at({ accountId: id, reason: 'motivo bem longo' }))).status).toBe(201);
    expect((await controller.request(at({ accountId: 'x' }))).status).toBe(400);
    expect(await controller.cancel(at())).toMatchObject({ status: 200, body: { state: 'cancelled' } });
    expect(await controller.complete(at({ confirmEmail: 'ana@example.com' })))
      .toMatchObject({ status: 200, body: { state: 'completed', confirmedAt: '2026-12-11T10:00:00.000Z' } });
    expect((await controller.complete(at({}))).status).toBe(400);
    expect((await controller.cancel(at(undefined, { id: 'x' }))).status).toBe(404);
    expect((await controller.complete(at({ confirmEmail: 'a@b.c' }, { id: 'x' }))).status).toBe(404);
    expect(await controller.confirm(at({ token: 'a'.repeat(20) }))).toEqual({ status: 204, body: null });
    expect((await controller.confirm(at({ token: 'b'.repeat(20) }))).status).toBe(400);
    expect((await controller.confirm(at({}))).status).toBe(400);
    expect((await controller.list(at(undefined, { id }, 'other'))).status).toBe(401);
  });

  it('maps the mailed-token preview to the named target or an invalid token (XNU-153)', async () => {
    const deletions = {
      preview: async (token: string) => (token === 'm'.repeat(20)
        ? { kind: 'member', target: 'Bia' }
        : { status: 'rejected' }),
    } as unknown as DeletionRequests;
    const controller = new DeletionController(deletions, operators, open);
    await expect(controller.preview(at({ token: 'm'.repeat(20) })))
      .resolves.toEqual({ status: 200, body: { kind: 'member', target: 'Bia' } });
    expect((await controller.preview(at({ token: 'x'.repeat(20) }))).status).toBe(400);
    expect((await controller.preview(at({}))).status).toBe(400);
    const closed = { allow: async () => false } as unknown as AttemptLimits;
    const limited = new DeletionController(deletions, operators, closed);
    expect((await limited.preview(at({ token: 'm'.repeat(20) }))).status).toBe(429);
  });

  it('maps refusals and a rate-limited confirmation', async () => {
    const answers = [
      { status: 'denied' }, { status: 'not_found' }, { status: 'invalid', fields: ['reason'] },
      { status: 'conflict', code: 'open_exists' },
    ];
    const deletions = { list: async () => answers.shift() } as unknown as DeletionRequests;
    const closed = { allow: async () => false } as unknown as AttemptLimits;
    const controller = new DeletionController(deletions, operators, closed);
    expect((await controller.list(at())).status).toBe(403);
    expect((await controller.list(at())).status).toBe(404);
    expect(await controller.list(at())).toEqual({ status: 400, body: { code: 'validation_failed', fields: ['reason'] } });
    expect(await controller.list(at())).toEqual({ status: 409, body: { code: 'open_exists', fields: [] } });
    expect((await controller.confirm(at({ token: 'a'.repeat(20) }))).status).toBe(429);
  });
});
