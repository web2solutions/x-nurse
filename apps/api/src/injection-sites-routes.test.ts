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

describe('injection-site routes (XNU-175, 001/FR-022, FR-044, AC-022.1, AC-044.1)', () => {
  it('lists the system sites, adds a member site, and confirms doses with rotation sites', async () => {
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
    try {
      const credentials = { email: 'ana@example.com', password: 'correct horse battery' };
      await call('POST', '/v1/app/auth/sign-up', undefined, { ...credentials, timeZone: 'UTC' });
      const token = /confirmar#([\w-]+)/u.exec(JSON.parse(sent.at(-1)!).Text as string)![1];
      await call('POST', '/v1/app/auth/confirm', undefined, { token });
      const signed = await call('POST', '/v1/app/auth/sign-in', undefined, credentials);
      const ana = signed.body.accessToken as string;

      // The rotation endpoints need a customer.
      expect((await call('GET', '/v1/app/injection-sites')).status).toBe(401);
      expect((await call('POST', '/v1/app/injection-sites', undefined, { label: 'X' })).status)
        .toBe(401);

      // The eight system sites, shared by everyone.
      const initial = await call('GET', '/v1/app/injection-sites', ana);
      expect(initial.status).toBe(200);
      const systemSites = initial.body.sites as {
        id: string; code: string; memberId: string | null;
      }[];
      expect(systemSites.map((site) => site.code)).toEqual([
        'abdomen-left', 'abdomen-right', 'thigh-left', 'thigh-right',
        'deltoid-left', 'deltoid-right', 'glute-left', 'glute-right',
      ]);
      expect(systemSites.every((site) => site.memberId === null)).toBe(true);

      // A site the member adds belongs to them and lands at the end of the rotation.
      const added = await call('POST', '/v1/app/injection-sites', ana, { label: 'Panturrilha esquerda' });
      expect(added).toMatchObject({ status: 201, body: { label: 'Panturrilha esquerda' } });
      expect((added.body.memberId as string).length).toBeGreaterThan(0);
      const after = await call('GET', '/v1/app/injection-sites', ana);
      expect((after.body.sites as { label: string }[]).at(-1))
        .toMatchObject({ label: 'Panturrilha esquerda' });

      // The label contract of the add endpoint.
      expect((await call('POST', '/v1/app/injection-sites', ana, { label: '' })).status).toBe(400);
      expect((await call('POST', '/v1/app/injection-sites', ana, { label: 'x'.repeat(61) })).status)
        .toBe(400);

      // An in-use item with two pending doses, so the suggestion and the advance are visible.
      const item = await call('POST', '/v1/app/inventory', ana, {
        productSlug: 'bpc-157', quantityMode: 'mass', totalMg: 10, needsReconstitution: true,
      });
      const itemId = item.body.id as string;
      await call('POST', `/v1/app/inventory/${itemId}/reconstitute`, ana, { volumeMl: 2 });
      const protocols = await call('GET', '/v1/app/protocols', ana);
      const cycleId = (protocols.body.protocols as { id: string }[])[0]!.id;
      await call('PATCH', `/v1/app/protocols/${cycleId}`, ana, {
        itemId, doseMg: 0.5, frequency: 'daily', times: ['08:00', '09:00'],
      });

      // With no recorded site the suggestion is the first of the sequence for both doses.
      const today = await call('GET', '/v1/app/today', ana);
      const doses = today.body.doses as {
        id: string;
        state: string;
        suggestedSite: { id: string; code: string } | null;
      }[];
      expect(doses).toHaveLength(2);
      expect(doses.every((dose) => dose.suggestedSite?.code === 'abdomen-left')).toBe(true);

      // A site outside the member's rotation is refused and records nothing (AC-022.1).
      const [first, second] = doses;
      expect(await call('POST', `/v1/app/doses/${first!.id}/confirm`, ana, {
        siteId: '00000000-0000-4000-8000-0000000000ff',
      })).toEqual({ status: 409, body: { code: 'site_unknown', fields: [] } });
      const still = await call('GET', '/v1/app/today', ana);
      const firstDose = (still.body.doses as { id: string; state: string }[])
        .find((dose) => dose.id === first!.id);
      expect(firstDose).toMatchObject({ state: 'pending' });

      // Following the suggestion records the site; the next dose of the product advances.
      const abdomenLeft = systemSites.find((site) => site.code === 'abdomen-left')!;
      expect((await call('POST', `/v1/app/doses/${first!.id}/confirm`, ana, {
        siteId: abdomenLeft.id,
      })).body).toMatchObject({ state: 'taken' });
      const advanced = await call('GET', '/v1/app/today', ana);
      expect((advanced.body.doses as typeof doses).find((dose) => dose.id === second!.id))
        .toMatchObject({ suggestedSite: { code: 'abdomen-right' } });

      // The member's own site is a valid choice too: confirming the second dose with it lands.
      expect((await call('POST', `/v1/app/doses/${second!.id}/confirm`, ana, {
        siteId: (added.body as { id: string }).id,
      })).body).toMatchObject({ state: 'taken' });

      // A linked member of another group never sees the personal site and cannot touch the dose.
      await call('POST', '/v1/app/auth/sign-up', undefined, {
        email: 'bia@example.com', password: 'correct horse battery', timeZone: 'UTC',
      });
      const biaToken = /confirmar#([\w-]+)/u.exec(JSON.parse(sent.at(-1)!).Text as string)![1];
      await call('POST', '/v1/app/auth/confirm', undefined, { token: biaToken });
      const biaSigned = await call('POST', '/v1/app/auth/sign-in', undefined, {
        email: 'bia@example.com', password: 'correct horse battery',
      });
      const bia = biaSigned.body.accessToken as string;
      const biaSites = await call('GET', '/v1/app/injection-sites', bia);
      expect((biaSites.body.sites as unknown[]).length).toBe(8);
      expect((await call('POST', `/v1/app/doses/${first!.id}/confirm`, bia, {
        siteId: (added.body as { id: string }).id,
      })).status).toBe(404);
    } finally {
      await new Promise((resolve) => { server.close(resolve); });
      await container.close();
    }
  }, 60_000);
});
