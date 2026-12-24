import type { Server } from 'node:http';
import { describe, expect, it } from 'bun:test';
import { migrateUp, migrationsDirectory } from '@x-nurse/adapters';
import { dryRunDatabase } from '@x-nurse/adapters/testing';
import Container from './container';

const env = {
  DATABASE_URL: 'postgres://unused',
  ALLOWED_ORIGINS: 'http://127.0.0.1:5176',
  ACCESS_TOKEN_SECRET: 'test-only-access-secret-0123456789abcdef',
  APP_ORIGIN: 'http://127.0.0.1:5176',
  MAILPIT_URL: 'http://mail.test',
  OPERATOR_SECRET_KEY: Buffer.alloc(32, 3).toString('base64'),
  HEALTH_FIELD_KEYS: `k1:${Buffer.alloc(32, 4).toString('base64')}`,
  JOB_SECRET: 'test-only-job-secret-0123456789abcdef',
  SITE_URL: 'http://127.0.0.1:3100',
  SITE_REFRESH_SECRET: 'test-only-refresh-secret-0123456789abcdef',
};

function listen(server: Server): Promise<string> {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolve(`http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`);
    });
  });
}

describe('schedule routes (XNU-81, 001/FR-010, FR-011, FR-013, FR-018, FR-019)', () => {
  it('scopes protocols and doses to the signed-in customer and maps refusals', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    // A published product, written by the migration owner as test setup.
    await database.query(`
      INSERT INTO product_categories (id, slug, name_en, name_pt)
        VALUES ('00000000-0000-4000-8000-0000000000a1', 'cat', 'Cat', 'Cat');
      INSERT INTO products (id, slug, name, type, category_id, lifecycle, reconstituted_shelf_days,
          content_origin, created_at, updated_at)
        VALUES ('00000000-0000-4000-8000-0000000000b1', 'bpc-157', 'BPC-157', 'peptide',
          '00000000-0000-4000-8000-0000000000a1', 'published', 60, 'operator', now(), now());
    `);
    const sent: string[] = [];
    const container = new Container(env, () => database, async (_url, init) => {
      sent.push(String(init.body));
      return new Response('{}', { status: 200 });
    });
    const server = container.server().create();
    const base = await listen(server);
    const call = async (method: string, path: string, token?: string, body?: unknown) => {
      const response = await fetch(`${base}${path}`, {
        method,
        headers: {
          'content-type': 'application/json',
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      return { status: response.status, body: await response.json() as Record<string, unknown> };
    };
    const customer = async (email: string) => {
      const credentials = { email, password: 'correct horse battery' };
      await call('POST', '/v1/app/auth/sign-up', undefined, { ...credentials, timeZone: 'UTC' });
      const token = /confirmar#([\w-]+)/u.exec(JSON.parse(sent.at(-1)!).Text as string)![1];
      await call('POST', '/v1/app/auth/confirm', undefined, { token });
      const signed = await call('POST', '/v1/app/auth/sign-in', undefined, credentials);
      return signed.body.accessToken as string;
    };
    try {
      const ana = await customer('ana@example.com');
      const bia = await customer('bia@example.com');
      const [zones] = await database.query('SELECT time_zone FROM groups ORDER BY time_zone') as [
        { time_zone: string }[], unknown,
      ];
      expect(zones).toEqual([{ time_zone: 'UTC' }, { time_zone: 'UTC' }]);
      const added = await call('POST', '/v1/app/inventory', ana, {
        productSlug: 'bpc-157', quantityMode: 'mass', totalMg: 10, needsReconstitution: true,
      });
      const itemId = added.body.id as string;
      const daily = {
        itemId, doseMg: 0.25, frequency: 'daily', times: ['08:00'],
      };
      expect((await call('GET', '/v1/app/protocols')).status).toBe(401);
      expect((await call('POST', '/v1/app/protocols', ana, { itemId })).status).toBe(400);
      expect(await call('POST', '/v1/app/protocols', ana, daily))
        .toEqual({ status: 409, body: { code: 'item_not_linkable', fields: [] } });

      await call('POST', `/v1/app/inventory/${itemId}/reconstitute`, ana, { volumeMl: 2 });
      const listed = await call('GET', '/v1/app/protocols', ana);
      const protocolId = (listed.body.protocols as { id: string }[])[0]?.id ?? '';
      const protocol = `/v1/app/protocols/${protocolId}`;
      expect(await call('PATCH', protocol, ana, { ...daily, doseMg: 0.5 })).toMatchObject({
        status: 200, body: { state: 'active', times: ['08:00'], kind: 'ad-hoc' },
      });
      expect((await call('POST', '/v1/app/protocols', ana, daily)).body.code).toBe('cycle_open');
      expect((await call('PATCH', protocol, ana, { doseMg: 0 })).status).toBe(400);

      // 001/FR-026, NFR-004 (XNU-192): the proposal is parsed in process and saves nothing;
      // the group's protocols stay exactly as they were.
      expect((await call('POST', '/v1/app/protocols/proposals', undefined, { text: '0.5 mg daily at 8am' })).status).toBe(401);
      expect((await call('POST', '/v1/app/protocols/proposals', ana, { text: '   ' })).status).toBe(400);
      expect(await call('POST', '/v1/app/protocols/proposals', ana, { text: '0.5 mg daily at 8am' }))
        .toEqual({
          status: 200,
          body: {
            proposal: {
              saved: false,
              dose: '0.5',
              unit: 'mg',
              frequency: 'daily',
              intervalDays: null,
              weekdays: [],
              time: '08:00',
              ambiguities: [],
            },
          },
        });
      expect((await call('GET', '/v1/app/protocols', ana)).body.protocols).toHaveLength(1);

      const today = await call('GET', '/v1/app/today', ana);
      const [dose] = today.body.doses as { id: string }[];
      const doseUrl = `/v1/app/doses/${dose!.id}`;
      expect((await call('PATCH', doseUrl, ana, { doseMg: 0.5, unit: 'ml' })).status).toBe(400);
      expect((await call('PATCH', doseUrl, ana, { doseMg: 0.5, unit: 'mg', note: 'ajustada' })).body)
        .toMatchObject({ doseMg: 0.5, note: 'ajustada', state: 'pending' });
      expect((await call('POST', `${doseUrl}/confirm`, ana)).body).toMatchObject({ state: 'taken' });
      expect((await call('POST', `${doseUrl}/confirm`, ana)).body.code).toBe('not_pending');
      expect((await call('POST', `${doseUrl}/undo`, ana)).body).toMatchObject({ state: 'pending' });
      expect((await call('POST', '/v1/app/doses/batch', ana, {})).status).toBe(400);
      expect((await call('POST', '/v1/app/doses/batch', ana, { itemId, amountsMg: [0.2, 0.3] })).body)
        .toMatchObject({ deductedMg: 0.5, confirmed: true });
      expect((await call('POST', `${doseUrl}/undo`, ana)).body).toMatchObject({ state: 'pending' });
      expect((await call('POST', `${doseUrl}/undo`, ana)).body.code).toBe('not_decided');
      expect((await call('POST', `${doseUrl}/reject`, ana)).body).toMatchObject({ state: 'rejected' });

      // Another group never sees or changes the protocol or the dose.
      expect((await call('GET', '/v1/app/protocols', bia)).body).toEqual({ protocols: [] });
      expect((await call('GET', '/v1/app/today', bia)).body.doses).toEqual([]);
      expect((await call('POST', `${doseUrl}/undo`, bia)).status).toBe(404);
      expect((await call('POST', `${protocol}/pause`, bia)).status).toBe(404);

      expect((await call('POST', `${protocol}/resume`, ana)).body.code).toBe('state_unchanged');
      expect((await call('POST', `${protocol}/pause`, ana)).body).toMatchObject({ state: 'paused' });
      expect((await call('POST', `${protocol}/resume`, ana)).body).toMatchObject({ state: 'active' });
      expect((await call('POST', `${protocol}/complete`, ana)).body)
        .toMatchObject({ state: 'completed', endedOn: expect.any(String) });
      const reused = await call('POST', `${protocol}/reuse`, ana);
      expect(reused.status).toBe(201);
      const copyId = (reused.body as { id?: string }).id ?? '';
      expect((await call('DELETE', `/v1/app/protocols/${copyId}`, ana)).status).toBe(200);
    } finally {
      await new Promise((resolve) => { server.close(resolve); });
      await container.close();
    }
  }, 60_000);

  it('001/FR-015 AC-015.1 copies a protocol configuration to another member of the group (XNU-205)', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    await database.query(`
      INSERT INTO product_categories (id, slug, name_en, name_pt)
        VALUES ('00000000-0000-4000-8000-0000000000a1', 'cat', 'Cat', 'Cat');
      INSERT INTO products (id, slug, name, type, category_id, lifecycle, reconstituted_shelf_days,
          content_origin, created_at, updated_at)
        VALUES ('00000000-0000-4000-8000-0000000000b1', 'bpc-157', 'BPC-157', 'peptide',
          '00000000-0000-4000-8000-0000000000a1', 'published', 60, 'operator', now(), now());
    `);
    const sent: string[] = [];
    const container = new Container(env, () => database, async (_url, init) => {
      sent.push(String(init.body));
      return new Response('{}', { status: 200 });
    });
    const server = container.server().create();
    const base = await listen(server);
    const call = async (method: string, path: string, token?: string, body?: unknown) => {
      const response = await fetch(`${base}${path}`, {
        method,
        headers: {
          'content-type': 'application/json',
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      return { status: response.status, body: await response.json() as Record<string, unknown> };
    };
    const customer = async (email: string) => {
      const credentials = { email, password: 'correct horse battery' };
      await call('POST', '/v1/app/auth/sign-up', undefined, { ...credentials, timeZone: 'UTC' });
      const token = /confirmar#([\w-]+)/u.exec(JSON.parse(sent.at(-1)!).Text as string)![1];
      await call('POST', '/v1/app/auth/confirm', undefined, { token });
      const signed = await call('POST', '/v1/app/auth/sign-in', undefined, credentials);
      return signed.body.accessToken as string;
    };
    try {
      const ana = await customer('ana@example.com');
      const bia = await customer('bia@example.com');
      const added = await call('POST', '/v1/app/inventory', ana, {
        productSlug: 'bpc-157', quantityMode: 'mass', totalMg: 10, needsReconstitution: true,
      });
      const itemId = added.body.id as string;
      await call('POST', `/v1/app/inventory/${itemId}/reconstitute`, ana, { volumeMl: 2 });
      const listed = await call('GET', '/v1/app/protocols', ana);
      const protocolId = (listed.body.protocols as { id: string }[])[0]?.id ?? '';
      const protocol = `/v1/app/protocols/${protocolId}`;
      expect(await call('PATCH', protocol, ana, {
        itemId, doseMg: 0.5, frequency: 'daily', times: ['08:00'],
      })).toMatchObject({ status: 200, body: { state: 'active' } });

      const theo = (await call('POST', '/v1/app/members', ana, { name: 'Theo', role: 'dependent' }))
        .body as { id: string };
      expect((await call('POST', `${protocol}/copy`, ana, {})).status).toBe(400);
      // An unknown or malformed member answers not_found, the domain vocabulary for a
      // target that does not exist in the group (members carry no uuid schema elsewhere).
      expect(await call('POST', `${protocol}/copy`, ana, { memberId: 'x' }))
        .toMatchObject({ status: 404, body: { code: 'not_found' } });
      const copied = await call('POST', `${protocol}/copy`, ana, { memberId: theo.id });
      expect(copied.status).toBe(201);
      expect(copied.body).toMatchObject({
        state: 'active', doseMg: 0.5, memberId: theo.id, itemId, kind: 'explicit',
      });

      // The per-member cycle rule refuses a second open cycle of the product for Theo;
      // a protocol another group owns never opens to this group.
      expect((await call('POST', `${protocol}/copy`, ana, { memberId: theo.id })).body.code)
        .toBe('cycle_open');
      expect((await call('POST', `${protocol}/copy`, bia, { memberId: theo.id })).status).toBe(404);
      expect((await call('GET', '/v1/app/protocols', ana)).body.protocols).toHaveLength(2);

      // Each member keeps their own dose: Theo's copy moves to 1 mg and the owner's stays.
      const copyUrl = `/v1/app/protocols/${(copied.body as { id: string }).id}`;
      expect(await call('PATCH', copyUrl, ana, {
        itemId, doseMg: 1, frequency: 'daily', times: ['08:00'], reason: 'manual',
      })).toMatchObject({ status: 200, body: { doseMg: 1 } });
      const after = (await call('GET', '/v1/app/protocols', ana)).body.protocols as {
        id: string; doseMg: number; memberId: string;
      }[];
      expect(after.find((row) => row.id === protocolId)).toMatchObject({ doseMg: 0.5 });
      expect(after.find((row) => row.id === (copied.body as { id: string }).id))
        .toMatchObject({ doseMg: 1, memberId: theo.id });

      // Both members have their own dose on the real schedule.
      const ownerRow = after.find((row) => row.id === protocolId) as { memberId: string };
      const today = (await call('GET', '/v1/app/today', ana)).body.doses as {
        doseMg: number; memberId: string;
      }[];
      expect(today).toHaveLength(2);
      expect(today.map((dose) => `${dose.doseMg}:${dose.memberId}`).sort())
        .toEqual([`0.5:${ownerRow.memberId}`, `1:${theo.id}`].sort());
    } finally {
      await new Promise((resolve) => { server.close(resolve); });
      await container.close();
    }
  }, 60_000);

  it('replays the stored dose confirmation for the same key and refuses another request with 422 (XNU-169)', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    await database.query(`
      INSERT INTO product_categories (id, slug, name_en, name_pt)
        VALUES ('00000000-0000-4000-8000-0000000000a1', 'cat', 'Cat', 'Cat');
      INSERT INTO products (id, slug, name, type, category_id, lifecycle, reconstituted_shelf_days,
          content_origin, created_at, updated_at)
        VALUES ('00000000-0000-4000-8000-0000000000b1', 'bpc-157', 'BPC-157', 'peptide',
          '00000000-0000-4000-8000-0000000000a1', 'published', 60, 'operator', now(), now());
    `);
    const sent: string[] = [];
    const container = new Container(env, () => database, async (_url, init) => {
      sent.push(String(init.body));
      return new Response('{}', { status: 200 });
    });
    const server = container.server().create();
    const base = await listen(server);
    const call = async (
      method: string,
      path: string,
      token?: string,
      body?: unknown,
      headers: Record<string, string> = {},
    ) => {
      const response = await fetch(`${base}${path}`, {
        method,
        headers: {
          'content-type': 'application/json',
          ...(token ? { authorization: `Bearer ${token}` } : {}),
          ...headers,
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      return { status: response.status, body: await response.json() as Record<string, unknown> };
    };
    try {
      await call('POST', '/v1/app/auth/sign-up', undefined, {
        email: 'ana@example.com', password: 'correct horse battery', timeZone: 'UTC',
      });
      const token = /confirmar#([\w-]+)/u.exec(JSON.parse(sent.at(-1)!).Text as string)![1];
      await call('POST', '/v1/app/auth/confirm', undefined, { token });
      const signed = await call('POST', '/v1/app/auth/sign-in', undefined, {
        email: 'ana@example.com', password: 'correct horse battery',
      });
      const ana = signed.body.accessToken as string;

      const added = await call('POST', '/v1/app/inventory', ana, {
        productSlug: 'bpc-157', quantityMode: 'mass', totalMg: 10, needsReconstitution: true,
      });
      const itemId = added.body.id as string;
      await call('POST', `/v1/app/inventory/${itemId}/reconstitute`, ana, { volumeMl: 2 });
      const listed = await call('GET', '/v1/app/protocols', ana);
      const protocolId = (listed.body.protocols as { id: string }[])[0]?.id ?? '';
      await call('PATCH', `/v1/app/protocols/${protocolId}`, ana, {
        itemId, doseMg: 0.5, frequency: 'daily', times: ['08:00'],
      });
      const today = await call('GET', '/v1/app/today', ana);
      const [dose] = today.body.doses as { id: string }[];
      const confirmUrl = `/v1/app/doses/${dose!.id}/confirm`;

      // First request runs the confirmation; the identical replay answers the stored response
      // instead of the `not_pending` refusal an unkeyed second confirmation gets.
      const idem = { 'idempotency-key': 'confirm-key-1' };
      const first = await call('POST', confirmUrl, ana, {}, idem);
      expect(first.status).toBe(200);
      expect(first.body).toMatchObject({ state: 'taken' });
      const replay = await call('POST', confirmUrl, ana, {}, idem);
      expect(replay.status).toBe(200);
      expect(replay.body).toEqual(first.body);

      // The same key carrying a different request is a 422 and saves nothing.
      const conflict = await call('POST', confirmUrl, ana, { note: 'outro pedido' }, idem);
      expect(conflict.status).toBe(422);
      expect(conflict.body).toEqual({ code: 'idempotency_conflict', fields: [] });
      const after = await call('POST', confirmUrl, ana, {}, idem);
      expect(after.status).toBe(200);
      expect(after.body).toEqual(first.body);

      // The stored row keeps the request hash (decision 0019 item 8); the table forces
      // row-level security even on its owner, so the read goes through the group scope.
      const stored = await database.transaction(async (transaction) => {
        await database.query('SET LOCAL ROLE app_auth', { transaction });
        await database.query(
          `SELECT set_config('app.group_id',
             (SELECT group_id::text FROM accounts WHERE email = 'ana@example.com'), true)`,
          { transaction },
        );
        await database.query('SET LOCAL ROLE app_customer', { transaction });
        const [rows] = await database.query(
          `SELECT request_hash, expires_at FROM idempotency_keys
           WHERE idempotency_key = 'confirm-key-1'`,
          { transaction },
        );
        return (rows as { request_hash: string; expires_at: Date }[])[0]!;
      });
      expect(stored.request_hash).toMatch(/^[0-9a-f]{64}$/u);
      expect(stored.expires_at.getTime() - Date.now()).toBeGreaterThan(23 * 60 * 60 * 1000);

      // Without the key the route behaves exactly as before.
      const undone = await call('POST', confirmUrl.replace(/\/confirm$/u, '/undo'), ana);
      expect(undone.body).toMatchObject({ state: 'pending' });
      expect((await call('POST', confirmUrl, ana)).status).toBe(200);
      expect((await call('POST', confirmUrl, ana)).body.code).toBe('not_pending');
    } finally {
      await new Promise((resolve) => { server.close(resolve); });
      await container.close();
    }
  }, 60_000);

  it('FR-038 serves the routine windows, edits both scopes, and decides a window', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    await database.query(`
      INSERT INTO product_categories (id, slug, name_en, name_pt)
        VALUES ('00000000-0000-4000-8000-0000000000a1', 'cat', 'Cat', 'Cat');
      INSERT INTO products (id, slug, name, type, category_id, lifecycle, reconstituted_shelf_days,
          content_origin, created_at, updated_at)
        VALUES ('00000000-0000-4000-8000-0000000000b1', 'bpc-157', 'BPC-157', 'peptide',
          '00000000-0000-4000-8000-0000000000a1', 'published', 60, 'operator', now(), now());
    `);
    const sent: string[] = [];
    const container = new Container(env, () => database, async (_url, init) => {
      sent.push(String(init.body));
      return new Response('{}', { status: 200 });
    });
    const server = container.server().create();
    const base = await listen(server);
    const call = async (method: string, path: string, token?: string, body?: unknown) => {
      const response = await fetch(`${base}${path}`, {
        method,
        headers: {
          'content-type': 'application/json',
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      return { status: response.status, body: await response.json() as Record<string, unknown> };
    };
    try {
      await call('POST', '/v1/app/auth/sign-up', undefined, {
        email: 'ana@example.com', password: 'correct horse battery', timeZone: 'UTC',
      });
      const token = /confirmar#([\w-]+)/u.exec(JSON.parse(sent.at(-1)!).Text as string)![1];
      await call('POST', '/v1/app/auth/confirm', undefined, { token });
      const signed = await call('POST', '/v1/app/auth/sign-in', undefined, {
        email: 'ana@example.com', password: 'correct horse battery',
      });
      const ana = signed.body.accessToken as string;

      // Sign-up seeded the three default windows (001/FR-038).
      const listed = await call('GET', '/v1/app/windows', ana);
      expect(listed.body).toMatchObject({ own: false });
      const seeded = listed.body.windows as { name: string }[];
      expect(seeded.map((window) => window.name)).toEqual(['Manhã', 'Tarde', 'Noite']);
      expect((await call('GET', '/v1/app/windows')).status).toBe(401);

      // Validation runs first; an overlapping or empty set is refused with 409.
      expect((await call('PUT', '/v1/app/group/windows', ana, {
        windows: [{ name: 'A', startsAt: '25:00', endsAt: '12:00' }],
      })).status).toBe(400);
      expect(await call('PUT', '/v1/app/group/windows', ana, {
        windows: [
          { name: 'A', startsAt: '08:00', endsAt: '12:00' },
          { name: 'B', startsAt: '11:00', endsAt: '18:00' },
        ],
      })).toEqual({ status: 409, body: { code: 'window_invalid', fields: [] } });
      expect(await call('PUT', '/v1/app/group/windows', ana, { windows: [] }))
        .toEqual({ status: 409, body: { code: 'windows_required', fields: [] } });
      expect((await call('PUT', '/v1/app/windows', ana, {
        windows: [{ name: 'A', startsAt: '24:00', endsAt: '12:00' }],
      })).status).toBe(400);
      const saved = await call('PUT', '/v1/app/group/windows', ana, {
        windows: [{ name: 'Dia', startsAt: '06:00', endsAt: '24:00' }],
      });
      expect(saved.status).toBe(200);
      const [dia] = saved.body.windows as { id: string; name: string }[];
      expect(dia!.name).toBe('Dia');

      // The member override rules the member alone; an empty set returns to the group's.
      expect((await call('PUT', '/v1/app/windows', ana, {
        windows: [{ name: 'Cedo', startsAt: '05:00', endsAt: '11:00' }],
      })).status).toBe(200);
      await expect(call('GET', '/v1/app/windows', ana)).resolves.toMatchObject({
        status: 200, body: { own: true, windows: [{ name: 'Cedo' }] },
      });
      await call('PUT', '/v1/app/windows', ana, { windows: [] });
      await expect(call('GET', '/v1/app/windows', ana)).resolves.toMatchObject({
        status: 200, body: { own: false, windows: [{ name: 'Dia' }] },
      });

      // A dose of the day carries its window; the window confirm decides every pending dose.
      const added = await call('POST', '/v1/app/inventory', ana, {
        productSlug: 'bpc-157', quantityMode: 'mass', totalMg: 10, needsReconstitution: true,
      });
      const itemId = added.body.id as string;
      await call('POST', `/v1/app/inventory/${itemId}/reconstitute`, ana, { volumeMl: 2 });
      const protocols = await call('GET', '/v1/app/protocols', ana);
      const protocolId = (protocols.body.protocols as { id: string }[])[0]?.id ?? '';
      await call('PATCH', `/v1/app/protocols/${protocolId}`, ana, {
        itemId, doseMg: 0.5, frequency: 'daily', times: ['08:00'],
      });
      const today = await call('GET', '/v1/app/today', ana);
      expect(today.body.windows).toMatchObject([{ name: 'Dia' }]);
      const [dose] = today.body.doses as { id: string; windowId: string }[];
      expect(dose!.windowId).toBe(dia!.id);
      expect(await call('POST', `/v1/app/windows/${dia!.id}/confirm`, ana))
        .toEqual({ status: 200, body: { decided: 1, left: 0 } });
      expect((await call('POST', `/v1/app/windows/${dia!.id}/reject`, ana)).body)
        .toEqual({ decided: 0, left: 0 });
      expect((await call('POST', `/v1/app/doses/${dose!.id}/undo`, ana)).body)
        .toMatchObject({ state: 'pending' });
      expect(await call('POST', `/v1/app/windows/${dia!.id}/reject`, ana))
        .toEqual({ status: 200, body: { decided: 1, left: 0 } });
      expect((await call(
        'POST',
        '/v1/app/windows/00000000-0000-4000-8000-0000000000ff/confirm',
        ana,
      )).status).toBe(404);
    } finally {
      await new Promise((resolve) => { server.close(resolve); });
      await container.close();
    }
  }, 60_000);

  it('001/FR-039 AC-039.1 confirms two doses of the same member at the same time as one shot', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    await database.query(`
      INSERT INTO product_categories (id, slug, name_en, name_pt)
        VALUES ('00000000-0000-4000-8000-0000000000a1', 'cat', 'Cat', 'Cat');
      INSERT INTO products (id, slug, name, type, category_id, lifecycle, reconstituted_shelf_days,
          content_origin, created_at, updated_at)
        VALUES ('00000000-0000-4000-8000-0000000000b1', 'bpc-157', 'BPC-157', 'peptide',
          '00000000-0000-4000-8000-0000000000a1', 'published', 60, 'operator', now(), now()),
         ('00000000-0000-4000-8000-0000000000b2', 'tb-500', 'TB-500', 'peptide',
          '00000000-0000-4000-8000-0000000000a1', 'published', 60, 'operator', now(), now());
    `);
    const sent: string[] = [];
    const container = new Container(env, () => database, async (_url, init) => {
      sent.push(String(init.body));
      return new Response('{}', { status: 200 });
    });
    const server = container.server().create();
    const base = await listen(server);
    const call = async (
      method: string,
      path: string,
      token?: string,
      body?: unknown,
      key?: string,
    ) => {
      const response = await fetch(`${base}${path}`, {
        method,
        headers: {
          'content-type': 'application/json',
          ...(key ? { 'idempotency-key': key } : {}),
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      return { status: response.status, body: await response.json() as Record<string, unknown> };
    };
    try {
      await call('POST', '/v1/app/auth/sign-up', undefined, {
        email: 'ana@example.com', password: 'correct horse battery', timeZone: 'UTC',
      });
      const token = /confirmar#([\w-]+)/u.exec(JSON.parse(sent.at(-1)!).Text as string)![1];
      await call('POST', '/v1/app/auth/confirm', undefined, { token });
      const signed = await call('POST', '/v1/app/auth/sign-in', undefined, {
        email: 'ana@example.com', password: 'correct horse battery',
      });
      const ana = signed.body.accessToken as string;

      await Promise.all(['bpc-157', 'tb-500'].map(async (slug) => {
        const added = await call('POST', '/v1/app/inventory', ana, {
          productSlug: slug, quantityMode: 'mass', totalMg: 10, needsReconstitution: true,
        });
        const itemId = added.body.id as string;
        await call('POST', `/v1/app/inventory/${itemId}/reconstitute`, ana, { volumeMl: 2 });
        const listed = await call('GET', '/v1/app/protocols', ana);
        const protocol = (listed.body.protocols as { id: string; itemId: string }[])
          .find((row) => row.itemId === itemId)!;
        expect((await call('PATCH', `/v1/app/protocols/${protocol.id}`, ana, {
          itemId, doseMg: 0.5, frequency: 'daily', times: ['08:00'],
        })).status).toBe(200);
        return itemId;
      }));

      const today = await call('GET', '/v1/app/today', ana);
      const doses = today.body.doses as { id: string }[];
      expect(doses).toHaveLength(2);
      const ids = doses.map((dose) => dose.id);

      expect((await call('POST', '/v1/app/doses/combined-injection', undefined, { doseIds: ids })).status)
        .toBe(401);
      expect((await call('POST', '/v1/app/doses/combined-injection', ana, { doseIds: [ids[0]] })).status)
        .toBe(400);
      expect(await call('POST', '/v1/app/doses/combined-injection', ana, {
        doseIds: ['00000000-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-0000000000e2'],
      })).toEqual({ status: 404, body: { code: 'not_found', fields: [] } });
      // A site outside the member's rotation refuses the shot and records nothing.
      expect(await call('POST', '/v1/app/doses/combined-injection', ana, {
        doseIds: ids,
        siteId: '00000000-0000-4000-8000-0000000000ff',
      })).toEqual({ status: 409, body: { code: 'site_unknown', fields: [] } });

      const path = '/v1/app/doses/combined-injection';
      const input = { doseIds: ids, note: 'aplicação dupla' };
      const confirmed = await call('POST', path, ana, input, 'combined-one');
      expect(confirmed.status).toBe(200);
      // 002/T-109. Replaying a confirmed group must not deduct stock twice.
      expect(await call('POST', path, ana, input, 'combined-one')).toEqual(confirmed);
      expect(await call('POST', path, ana, { ...input, note: 'changed' }, 'combined-one'))
        .toEqual({ status: 422, body: { code: 'idempotency_conflict', fields: [] } });
      const decided = confirmed.body.doses as { state: string; injectionGroupId: string | null }[];
      expect(decided.map((dose) => dose.state)).toEqual(['taken', 'taken']);
      expect(decided[0]!.injectionGroupId).not.toBeNull();
      expect(decided[1]!.injectionGroupId).toBe(decided[0]!.injectionGroupId);

      // Each product deducted its own quantity from its own item.
      const stock = await call('GET', '/v1/app/inventory', ana);
      expect((stock.body.items as { remainingMg: number }[]).map((item) => item.remainingMg))
        .toEqual([9.5, 9.5]);

      // A decided shot answers not_pending, never a second deduction.
      expect(await call('POST', '/v1/app/doses/combined-injection', ana, { doseIds: ids }))
        .toEqual({ status: 409, body: { code: 'not_pending', fields: [] } });
      expect((await call('GET', '/v1/app/inventory', ana)).body).toEqual(stock.body);

      // Undoing both doses removes the entries and the shot's own row.
      await Promise.all(ids.map(async (id) => {
        expect((await call('POST', `/v1/app/doses/${id}/undo`, ana)).body)
          .toMatchObject({ state: 'pending', injectionGroupId: null });
      }));
      const [groups] = await database.query('SELECT count(*)::int AS count FROM injection_groups');
      expect(groups).toEqual([{ count: 0 }]);
      const restored = await call('GET', '/v1/app/inventory', ana);
      expect((restored.body.items as { remainingMg: number }[]).map((item) => item.remainingMg))
        .toEqual([10, 10]);
    } finally {
      await new Promise((resolve) => { server.close(resolve); });
      await container.close();
    }
  }, 60_000);
});
