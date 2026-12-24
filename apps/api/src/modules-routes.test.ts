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

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

const pdf = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n', 'utf8');

function listen(server: Server): Promise<string> {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolve(`http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`);
    });
  });
}

// 012 (T-010): the five coming-soon modules over HTTP — protocol detail and adjustments,
// progress, labs, orders, sharing, and the grant-signed file download of decision 0025.
describe('modules routes (012/FR-001..FR-042)', () => {
  it('wires the five modules and maps every refusal', async () => {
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
      const text = await response.text();
      let parsed: unknown = null;
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = text;
      }
      return { status: response.status, body: parsed as Record<string, unknown> };
    };
    try {
      await call('POST', '/v1/app/auth/sign-up', undefined, {
        email: 'dono@example.com', password: 'correct horse battery', timeZone: 'UTC',
      });
      const confirm = /confirmar#([\w-]+)/u.exec(JSON.parse(sent.at(-1)!).Text as string)![1];
      await call('POST', '/v1/app/auth/confirm', undefined, { token: confirm });
      const signed = await call('POST', '/v1/app/auth/sign-in', undefined, {
        email: 'dono@example.com', password: 'correct horse battery',
      });
      const token = signed.body.accessToken as string;

      // A protocol to work with: stock, reconstitute, and the ad-hoc protocol appears.
      const added = await call('POST', '/v1/app/inventory', token, {
        productSlug: 'bpc-157', quantityMode: 'mass', totalMg: 10, needsReconstitution: true,
      });
      const itemId = added.body.id as string;
      await call('POST', `/v1/app/inventory/${itemId}/reconstitute`, token, { volumeMl: 2 });
      const listed = await call('GET', '/v1/app/protocols', token);
      const protocolId = (listed.body.protocols as { id: string }[])[0]!.id;
      const protocol = `/v1/app/protocols/${protocolId}`;
      const missingId = '00000000-0000-4000-8000-000000000099';
      const extra = await call('POST', '/v1/app/inventory', token, {
        productSlug: 'bpc-157',
        quantityMode: 'mass',
        totalMg: 10,
        needsReconstitution: true,
        protocolId: missingId,
      });
      expect(extra.status).toBe(404);

      // Protocol detail, adherence, and a reasoned dose edit (012/FR-001, FR-003, FR-004).
      expect((await call('PATCH', `${protocol}/detail`, token, { description: 1 })).status).toBe(400);
      const detail = await call('PATCH', `${protocol}/detail`, token, {
        description: 'Ciclo de oito semanas.', notes: 'Geladeira.', plannedEnd: '2027-02-01',
      });
      expect(detail.status).toBe(200);
      expect(detail.body).toMatchObject({ description: 'Ciclo de oito semanas.' });
      expect((await call('GET', `${protocol}/adherence`, token)).body)
        .toMatchObject({ scheduled: expect.any(Number), taken: expect.any(Number) });
      expect((await call('GET', '/v1/app/protocols/none/adherence', token)).status).toBe(404);
      const edited = await call('PATCH', protocol, token, {
        itemId,
        doseMg: 1,
        frequency: 'daily',
        weekday: null,
        weekdays: [],
        intervalDays: null,
        times: ['08:00'],
        reason: 'titration_up',
        reasonNote: 'Boa tolerância.',
      });
      expect(edited.status).toBe(200);
      const adjustments = await call('GET', `${protocol}/adjustments`, token);
      expect(adjustments.body).toMatchObject({ adjustments: [{ reason: 'titration_up' }] });

      // Progress: weight, photo, grant download, and removals (012/FR-010..FR-013).
      expect((await call('GET', '/v1/app/progress')).status).toBe(401);
      const progress = await call('GET', '/v1/app/progress', token);
      expect(progress.status).toBe(200);
      const memberId = progress.body.memberId as string;
      // 012/FR-013. A missing member is never silently replaced with the owner.
      const target = `?memberId=${missingId}`;
      expect((await call('GET', `/v1/app/progress${target}`, token)).status).toBe(404);
      expect((await call('GET', `/v1/app/exams${target}`, token)).status).toBe(404);
      expect((await call('PUT', '/v1/app/progress/2026-12-06', token, {
        memberId: missingId, weightKg: 71,
      })).status).toBe(404);
      expect((await call('GET', `/v1/app/progress?memberId=${memberId}`, token)).status).toBe(200);
      expect((await call('PUT', '/v1/app/progress/2026-12-06', token, { memberId })).status).toBe(400);
      const weight = await call('PUT', '/v1/app/progress/2026-12-06', token, {
        memberId, weightKg: 71, note: 'início',
      });
      expect(weight.status).toBe(200);
      expect(weight.body).toMatchObject({ day: '2026-12-06', weightKg: 71, photos: [] });
      const noWeight = await call('POST', '/v1/app/progress/2026-12-07/photos', token, {
        memberId, angle: 'front', file: { contentType: 'image/png', dataBase64: png.toString('base64') },
      });
      expect(noWeight).toEqual({ status: 409, body: { code: 'weight_missing', fields: [] } });
      expect((await call('POST', '/v1/app/progress/2026-12-06/photos', token, { memberId })).status)
        .toBe(400);
      // 012/NFR-005. The JSON envelope fits, but the decoded file exceeds the 5 MiB limit.
      const dataBase64 = Buffer.alloc(5 * 1024 * 1024 + 1).toString('base64');
      const image = { contentType: 'image/png', dataBase64 };
      const tooLarge = { status: 413, body: { code: 'file_too_large', fields: [] } };
      expect(await call('POST', '/v1/app/progress/2026-12-06/photos', token, {
        memberId, angle: 'front', file: image,
      })).toEqual(tooLarge);
      expect(await call('POST', '/v1/app/inventory/proposals', token, { file: image }))
        .toEqual(tooLarge);
      expect(await call('POST', '/v1/app/exams', token, {
        memberId,
        source: 'pdf',
        collectedOn: '2026-12-10',
        file: { contentType: 'application/pdf', dataBase64 },
        values: [{ analyte: 'Colesterol total', value: '185', unit: 'mg/dL' }],
      })).toEqual(tooLarge);
      const photo = await call('POST', '/v1/app/progress/2026-12-06/photos', token, {
        memberId, angle: 'front', file: { contentType: 'image/png', dataBase64: png.toString('base64') },
      });
      expect(photo.status).toBe(200);
      const [saved] = photo.body.photos as { id: string; url: string }[];
      const url = new URL(`${base}${saved!.url}`);
      const download = await fetch(url);
      expect(download.status).toBe(200);
      expect(Buffer.from(await download.arrayBuffer())).toEqual(png);
      expect((await fetch(`${base}${url.pathname}?grant=forjado`)).status).toBe(404);
      expect((await call('DELETE', '/v1/app/progress/photos/none', token)).status).toBe(404);
      expect((await call('DELETE', `/v1/app/progress/photos/${saved!.id}`, token)).status).toBe(204);
      expect((await call('DELETE', `/v1/app/progress/photos/${saved!.id}`, token)).status).toBe(404);
      expect((await call('DELETE', '/v1/app/progress/2026-12-06', token)).status).toBe(400);
      expect((await call('DELETE', `/v1/app/progress/2026-12-06?memberId=${memberId}`, token)).status)
        .toBe(204);
      expect((await call('DELETE', `/v1/app/progress/2026-12-06?memberId=${memberId}`, token)).status)
        .toBe(404);

      // Labs: typed, unit rule, pdf with file, edit, delete (012/FR-020, FR-021).
      expect((await call('GET', '/v1/app/exams', token)).body).toMatchObject({ results: [] });
      expect((await call('POST', '/v1/app/exams', token, { memberId })).status).toBe(400);
      const typed = await call('POST', '/v1/app/exams', token, {
        memberId,
        collectedOn: '2026-12-10',
        source: 'typed',
        values: [{ analyte: 'Testosterona total', value: '612', unit: 'ng/dL' }],
      });
      expect(typed.status).toBe(201);
      const badUnit = await call('POST', '/v1/app/exams', token, {
        memberId,
        collectedOn: '2026-12-10',
        source: 'typed',
        values: [{ analyte: 'Testosterona total', value: '6', unit: 'mg/dL' }],
      });
      expect(badUnit).toEqual({ status: 409, body: { code: 'unit_not_allowed', fields: [] } });
      const noFile = await call('POST', '/v1/app/exams', token, {
        memberId,
        collectedOn: '2026-12-10',
        source: 'pdf',
        values: [{ analyte: 'Colesterol total', value: '185', unit: 'mg/dL' }],
      });
      expect(noFile.status).toBe(400);
      const wrongType = await call('POST', '/v1/app/exams', token, {
        memberId,
        collectedOn: '2026-12-10',
        source: 'pdf',
        values: [{ analyte: 'Colesterol total', value: '185', unit: 'mg/dL' }],
        file: { contentType: 'image/png', dataBase64: png.toString('base64') },
      });
      expect(wrongType.status).toBe(400);
      const scanned = await call('POST', '/v1/app/exams', token, {
        memberId,
        collectedOn: '2026-12-10',
        source: 'pdf',
        values: [{ analyte: 'Colesterol total', value: '185', unit: 'mg/dL' }],
        file: { contentType: 'application/pdf', dataBase64: pdf.toString('base64') },
      });
      expect(scanned.status).toBe(201);
      const examId = scanned.body.id as string;
      const one = await call('GET', `/v1/app/exams/${examId}`, token);
      expect(one.status).toBe(200);
      const examFile = one.body.file as { url: string };
      const examDownload = await fetch(`${base}${examFile.url}`);
      expect(examDownload.status).toBe(200);
      expect(Buffer.from(await examDownload.arrayBuffer())).toEqual(pdf);
      expect((await call('PUT', `/v1/app/exams/${examId}`, token, { values: [] })).status).toBe(400);
      const updated = await call('PUT', `/v1/app/exams/${typed.body.id}`, token, {
        values: [{ analyte: 'Testosterona total', value: '648', unit: 'ng/dL' }],
      });
      expect(updated.status).toBe(200);
      expect((await call('GET', '/v1/app/exams/none', token)).status).toBe(404);
      expect((await call('PUT', '/v1/app/exams/none', token, {
        values: [{ analyte: 'A', value: '1', unit: 'mg/dL' }],
      })).status).toBe(404);
      expect((await call('DELETE', '/v1/app/exams/none', token)).status).toBe(404);
      expect((await call('DELETE', `/v1/app/exams/${examId}`, token)).status).toBe(204);
      expect((await fetch(`${base}${examFile.url}`)).status).toBe(404);

      // Orders and spending (012/FR-030..FR-033).
      expect((await call('GET', '/v1/app/orders', token)).body).toEqual({ orders: [] });
      expect((await call('POST', '/v1/app/orders', token, { orderedOn: '2026-12-01' })).status)
        .toBe(400);
      const order = await call('POST', '/v1/app/orders', token, {
        orderedOn: '2026-12-01',
        notes: 'fornecedor A',
        items: [{
          productSlug: 'bpc-157', quantity: 2, contentMg: 10, costUsd: 38,
        }],
      });
      expect(order.status).toBe(201);
      expect(order.body).toMatchObject({ amountUsd: 38, state: 'open' });
      const orderId = order.body.id as string;
      const missing = await call('POST', '/v1/app/orders', token, {
        orderedOn: '2026-12-01',
        items: [{
          productSlug: 'none', quantity: 1, contentMg: 1, costUsd: 1,
        }],
      });
      expect(missing.status).toBe(409);
      expect((await call('POST', `/v1/app/orders/${orderId}/ship`, token)).body)
        .toMatchObject({ state: 'in_transit' });
      expect((await call('POST', `/v1/app/orders/${orderId}/receive`, token)).body)
        .toMatchObject({ state: 'received' });
      expect((await call('POST', `/v1/app/orders/${orderId}/cancel`, token)).status).toBe(409);
      expect((await call('POST', '/v1/app/orders/none/ship', token)).status).toBe(404);
      const spending = await call('GET', '/v1/app/spending', token);
      expect(spending.status).toBe(200);
      expect(spending.body).toMatchObject({ month: { usd: expect.any(Number) } });
      const rate = await call('GET', '/v1/app/exchange-rate', token);
      expect(rate.status).toBe(200);
      expect(rate.body).toEqual({ rate: null });

      // Sharing: protocol link, calendar token, public reads, revocation (012/FR-040..FR-042).
      expect((await call('GET', '/v1/app/sharing', token)).body)
        .toEqual({ links: [], calendar: null });
      expect((await call('POST', '/v1/app/protocols/none/share', token)).status).toBe(404);
      const shared = await call('POST', `${protocol}/share`, token);
      expect(shared.status).toBe(200);
      const link = shared.body.link as { id: string; token: string };
      const visitor = await call('GET', `/v1/public/protocol-links/${link.token}`);
      expect(visitor.status).toBe(200);
      expect(visitor.body).toMatchObject({ name: 'BPC-157' });
      expect((await call('POST', '/v1/app/sharing/links/none/revoke', token)).status).toBe(404);
      expect((await call('POST', `/v1/app/sharing/links/${link.id}/revoke`, token)).status).toBe(204);
      expect((await call('GET', `/v1/public/protocol-links/${link.token}`)).status).toBe(404);
      expect((await call('POST', `/v1/app/sharing/links/${link.id}/revoke`, token)).status).toBe(404);
      const calendar = await call('POST', '/v1/app/sharing/calendar', token);
      expect(calendar.status).toBe(200);
      const calendarToken = (calendar.body.calendar as { token: string }).token;
      const feed = await call('GET', `/v1/public/calendar/${calendarToken}`);
      expect(feed.status).toBe(200);
      expect(feed.body.days).toHaveLength(7);
      expect((await call('POST', '/v1/app/sharing/calendar/revoke', token)).status).toBe(204);
      expect((await call('GET', `/v1/public/calendar/${calendarToken}`)).status).toBe(404);
      expect((await call('POST', '/v1/app/sharing/calendar/revoke', token)).status).toBe(404);

      // A linked member (decision 0011): owner-only desks refuse with 403 owner_only, the
      // member-scoped desks stay open (012/AC-042.1).
      await call('POST', '/v1/app/auth/sign-up', undefined, {
        email: 'theo@example.com', password: 'correct horse battery', timeZone: 'UTC',
      });
      const linkedConfirm = /confirmar#([\w-]+)/u.exec(JSON.parse(sent.at(-1)!).Text as string)![1];
      await call('POST', '/v1/app/auth/confirm', undefined, { token: linkedConfirm });
      const [movedRows] = await database.query(
        `UPDATE accounts SET group_id = (SELECT group_id FROM accounts WHERE email = 'dono@example.com')
         WHERE email = 'theo@example.com' RETURNING id, group_id`,
      ) as [{ id: string; group_id: string }[], unknown];
      const moved = movedRows[0]!;
      await database.query(
        'DELETE FROM members WHERE account_id = :accountId',
        { replacements: { accountId: moved.id } },
      );
      await database.query(
        `INSERT INTO members (id, group_id, account_id, name, role)
         VALUES ('00000000-0000-4000-8000-0000000000f1', :groupId, :accountId, 'Theo', 'dependent')`,
        { replacements: { groupId: moved.group_id, accountId: moved.id } },
      );
      const linkedSigned = await call('POST', '/v1/app/auth/sign-in', undefined, {
        email: 'theo@example.com', password: 'correct horse battery',
      });
      const linkedToken = linkedSigned.body.accessToken as string;
      const refusals = await Promise.all(
        ['/v1/app/orders', '/v1/app/spending', '/v1/app/sharing']
          .map((path) => call('GET', path, linkedToken)),
      );
      refusals.forEach((refused) => {
        expect(refused.status).toBe(403);
        expect(refused.body.code).toBe('owner_only');
      });
      const refusedShare = await call('POST', '/v1/app/sharing/calendar', linkedToken);
      expect(refusedShare.status).toBe(403);
      expect(refusedShare.body.code).toBe('owner_only');
      expect((await call('GET', '/v1/app/progress', linkedToken)).status).toBe(200);
      expect((await call('GET', '/v1/app/exams', linkedToken)).status).toBe(200);

      // T-115 (001/FR-004, decision 0011): a linked member stays inside their own progress.
      // Asking for the owner's member returns Theo's scope with none of the owner's records,
      // and writing while naming the owner's member lands on Theo's member only.
      const theoMemberId = '00000000-0000-4000-8000-0000000000f1';
      const ownerProgress = await call('GET', '/v1/app/progress', token);
      const ownerMemberId = ownerProgress.body.memberId as string;
      const ownerSave = await call('PUT', '/v1/app/progress/2026-12-06', token, {
        memberId: ownerMemberId, weightKg: 70.5,
      });
      expect(ownerSave.status).toBe(200);
      const crossRead = await call('GET', `/v1/app/progress?memberId=${ownerMemberId}`, linkedToken);
      expect(crossRead.status).toBe(200);
      expect(crossRead.body).toMatchObject({ memberId: theoMemberId, records: [] });
      const crossWrite = await call('PUT', '/v1/app/progress/2026-12-07', linkedToken, {
        memberId: ownerMemberId, weightKg: 80,
      });
      expect(crossWrite.status).toBe(200);
      expect(crossWrite.body).toMatchObject({ day: '2026-12-07', weightKg: 80, photos: [] });
      const ownerAfter = await call('GET', '/v1/app/progress', token);
      expect(ownerAfter.body.records).toHaveLength(1);
      expect(ownerAfter.body.records).toMatchObject([{ weightKg: 70.5 }]);
      const theoAfter = await call('GET', '/v1/app/progress', linkedToken);
      expect(theoAfter.body.records).toMatchObject([{ weightKg: 80 }]);
    } finally {
      await new Promise((resolve) => { server.close(resolve); });
      await container.close();
    }
  }, 120_000);
});
