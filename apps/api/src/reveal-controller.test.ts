import { describe, expect, it } from 'bun:test';
import type { HealthReveals, OperatorSignIn } from '@x-nurse/application';
import RevealController from './reveal-controller';
import type { ApiRequest } from './router';

const operators = {
  session: async (token: string) => (token === 't'
    ? { id: 'op-1', email: 'agent@example.com', roles: ['support'] }
    : null),
} as unknown as OperatorSignIn;

const id = '00000000-0000-4000-8000-000000000001';
const at = (body: unknown = undefined, params: Record<string, string> = { id }, token = 't'): ApiRequest => ({
  method: 'GET',
  path: '/',
  query: new URLSearchParams(),
  headers: { authorization: `Bearer ${token}` },
  body,
  params,
});

describe('reveal controller (003/FR-012)', () => {
  it('serializes a listing, an opened reveal, the content and the duration', async () => {
    const expiresAt = new Date('2026-12-11T10:15:00Z');
    const reveals = {
      list: async () => ({
        status: 'ok',
        listing: {
          revealMinutes: 15,
          items: [
            {
              memberId: id, memberName: 'Ana', kind: 'dose_note', itemId: id, onDay: '2026-12-10', reveal: { id, expiresAt },
            },
            {
              memberId: id, memberName: 'Ana', kind: 'health_profile', itemId: id, onDay: '2026-12-10', reveal: null,
            },
          ],
        },
      }),
      reveal: async () => ({ status: 'revealed', id, expiresAt }),
      read: async () => ({ status: 'ok', fields: [{ field: 'note', value: 'x' }] }),
      setRevealMinutes: async () => ({ status: 'saved', minutes: 30 }),
    } as unknown as HealthReveals;
    const controller = new RevealController(reveals, operators);
    const listed = await controller.list(at());
    expect(listed.status).toBe(200);
    expect((listed.body as { items: { reveal: unknown }[] }).items.map((item) => item.reveal))
      .toEqual([{ id, expiresAt: '2026-12-11T10:15:00.000Z' }, null]);
    expect(await controller.reveal(at({ kind: 'dose_note', itemId: id, justification: 'motivo bem longo' })))
      .toEqual({ status: 201, body: { id, expiresAt: '2026-12-11T10:15:00.000Z' } });
    expect(await controller.read(at())).toEqual({
      status: 200, headers: { 'cache-control': 'no-store' }, body: { fields: [{ field: 'note', value: 'x' }] },
    });
    expect(await controller.setMinutes(at({ minutes: 30 })))
      .toEqual({ status: 200, body: { minutes: 30 } });
  });

  it('maps refusals, bad input, expiry and an ended session', async () => {
    const reveals = {
      list: async () => ({ status: 'not_found' }),
      reveal: async () => ({ status: 'invalid', fields: ['justification'] }),
      read: async () => ({ status: 'expired' }),
      setRevealMinutes: async () => ({ status: 'denied' }),
    } as unknown as HealthReveals;
    const controller = new RevealController(reveals, operators);
    expect((await controller.list(at())).status).toBe(404);
    expect((await controller.list(at(undefined, { id: 'x' }))).status).toBe(404);
    expect((await controller.reveal(at(undefined, { id: 'x' }))).status).toBe(404);
    expect((await controller.reveal(at({ kind: 'dose_note' }))).status).toBe(400);
    expect(await controller.reveal(at({ kind: 'dose_note', itemId: id, justification: 'motivo bem longo' })))
      .toEqual({ status: 400, body: { code: 'validation_failed', fields: ['justification'] } });
    expect((await controller.read(at())).status).toBe(410);
    expect((await controller.read(at(undefined, { id: 'x' }))).status).toBe(410);
    expect((await controller.setMinutes(at({ minutes: 61 }))).status).toBe(400);
    expect((await controller.setMinutes(at({ minutes: 30 }))).status).toBe(403);
    expect((await controller.list(at(undefined, { id }, 'other'))).status).toBe(401);
    const denied = new RevealController({
      list: async () => ({ status: 'denied' }),
      read: async () => ({ status: 'denied' }),
      reveal: async () => ({ status: 'denied' }),
    } as unknown as HealthReveals, operators);
    expect((await denied.read(at())).status).toBe(403);
    expect((await denied.list(at())).status).toBe(403);
    expect((await denied.reveal(at({ kind: 'dose_note', itemId: id, justification: 'motivo bem longo' }))).status).toBe(403);
  });
});
