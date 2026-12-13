import type { Server } from 'node:http';
import { describe, expect, it } from 'bun:test';
import { migrateUp, migrationsDirectory } from '@x-nurse/adapters';
import { dryRunDatabase } from '@x-nurse/adapters/testing';
import { ApiClient } from '@x-nurse/contracts';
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

describe('member routes (XNU-56, 001/FR-004, AC-004.1, decision 0011)', () => {
  it('lets the owner manage members and an invited account see only its own doses', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    // A published product, written by the migration owner as test setup.
    await database.query(`
      INSERT INTO product_categories (id, slug, name_en, name_pt)
        VALUES ('00000000-0000-4000-8000-0000000000a1', 'cat', 'Cat', 'Cat');
      INSERT INTO products (id, slug, name, type, category_id, lifecycle, reconstituted_shelf_days,
          content_origin, created_at, updated_at)
        VALUES
          ('00000000-0000-4000-8000-0000000000b1', 'bpc-157', 'BPC-157', 'peptide',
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
    const api = new ApiClient(base, fetch);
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
    const cycle = async (token: string, productSlug: string, time: string) => {
      const added = await call('POST', '/v1/app/inventory', token, {
        productSlug, quantityMode: 'mass', totalMg: 10, needsReconstitution: true,
      });
      const itemId = added.body.id as string;
      await call('POST', `/v1/app/inventory/${itemId}/reconstitute`, token, { volumeMl: 2 });
      const listed = await api.protocols(token);
      const protocol = listed.find((entry) => entry.itemId === itemId)!;
      await call('PATCH', `/v1/app/protocols/${protocol.id}`, token, {
        itemId, doseMg: 0.25, frequency: 'daily', times: [time],
      });
      return protocol.id;
    };
    try {
      const ana = await customer('ana@example.com');
      const bia = await customer('bia@example.com');
      const cai = await customer('cai@example.com');
      expect((await call('GET', '/v1/app/members')).status).toBe(401);
      const [owner] = await api.members(ana);
      expect(owner).toMatchObject({ role: 'owner', email: 'ana@example.com' });

      expect(await call('POST', '/v1/app/members', ana, { name: ' ', role: 'dependent' }))
        .toEqual({ status: 400, body: { code: 'validation_failed', fields: ['name'] } });
      expect((await call('POST', '/v1/app/members', ana, { name: 'X', role: 'owner' })).status)
        .toBe(400);
      const theo = await api.addMember(ana, { name: 'Theo', role: 'dependent' });
      expect(theo).toMatchObject({
        name: 'Theo', role: 'dependent', email: null, active: true,
      });
      expect(await api.saveMember(ana, theo.id, { name: 'Theo M', role: 'child', notes: 'manhã' }))
        .toMatchObject({ name: 'Theo M', role: 'child', notes: 'manhã' });
      expect((await call('PUT', '/v1/app/members/missing', ana, { name: 'X', role: 'child' })).status)
        .toBe(404);
      expect((await call('PUT', `/v1/app/members/${theo.id}`, ana, {})).status).toBe(400);
      expect(await call('POST', `/v1/app/members/${owner!.id}/invitation`, ana))
        .toEqual({ status: 409, body: { code: 'not_invitable', fields: [] } });
      expect((await call('POST', '/v1/app/members/missing/invitation', ana)).status).toBe(404);
      const invitation = await api.inviteMember(ana, theo.id);
      expect(Date.parse(invitation.expiresAt)).toBeGreaterThan(Date.now());

      // The owner gives one cycle to Theo; the other stays the owner's.
      await cycle(ana, 'bpc-157', '07:00');
      const theirs = await cycle(ana, 'tb-500', '09:00');
      expect(await api.assignMember(ana, theirs, theo.id)).toMatchObject({ memberId: theo.id });
      expect((await call('PUT', `/v1/app/protocols/${theirs}/member`, ana, {})).status).toBe(400);
      expect((await call('PUT', `/v1/app/protocols/${theirs}/member`, ana, { memberId: 'x' })).status)
        .toBe(404);

      // Bia accepts the link and becomes Theo; the link works once.
      expect((await call('POST', '/v1/app/invitations/accept', bia, {})).status).toBe(400);
      await api.acceptInvitation(bia, invitation.token);
      expect(await call('POST', '/v1/app/invitations/accept', cai, { token: invitation.token }))
        .toEqual({ status: 409, body: { code: 'invalid', fields: [] } });

      // Theo sees and decides only the doses of the cycle given to him; admin stays the owner's.
      const own = await call('GET', '/v1/app/today', bia);
      const doses = own.body.doses as { id: string; dueTime: string }[];
      expect(doses.map((dose) => dose.dueTime)).toEqual(['09:00']);
      expect((await call('POST', `/v1/app/doses/${doses[0]!.id}/confirm`, bia)).body)
        .toMatchObject({ state: 'taken' });
      const all = (await call('GET', '/v1/app/today', ana)).body.doses as { id: string }[];
      expect(all).toHaveLength(2);
      const ownersDose = all.find((dose) => dose.id !== doses[0]!.id)!;
      expect((await call('POST', `/v1/app/doses/${ownersDose.id}/confirm`, bia)).status).toBe(404);
      expect(await call('GET', '/v1/app/members', bia))
        .toEqual({ status: 403, body: { code: 'owner_only', fields: [] } });
      expect((await call('GET', '/v1/app/inventory', bia)).status).toBe(403);
      expect((await api.members(ana)).map((member) => member.email))
        .toEqual(['ana@example.com', 'bia@example.com']);
    } finally {
      await new Promise((resolve) => { server.close(resolve); });
      await container.close();
    }
  }, 90_000);
});
