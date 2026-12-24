import { createHash, createHmac } from 'node:crypto';
import type { Server } from 'node:http';
import { describe, expect, it } from 'bun:test';
import {
  hashPassword, migrateUp, migrationsDirectory, PostgresFoodStore,
} from '@x-nurse/adapters';
import { Food } from '@x-nurse/application';
import { dryRunDatabase } from '@x-nurse/adapters/testing';
import type { Sequelize } from 'sequelize';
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

const editorId = '00000000-0000-4000-8000-000000000721';

function listen(server: Server): Promise<string> {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolve(`http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`);
    });
  });
}

type Caller = (method: string, path: string, token?: string, body?: unknown) => Promise<Response>;

function totp(secret: string, at: Date): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = [...secret].map((char) => alphabet.indexOf(char).toString(2).padStart(5, '0')).join('');
  const bytes = bits.match(/.{8}/gu);
  if (!bytes) {
    throw new Error('expected a totp secret');
  }
  const key = Buffer.from(bytes.map((byte) => Number.parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at.getTime() / 30_000)));
  const digest = createHmac('sha1', key).update(counter).digest();
  const last = digest[digest.length - 1];
  if (last === undefined) {
    throw new Error('expected a digest');
  }
  const offset = last % 16;
  const code = (digest.readUInt32BE(offset) % 0x80000000) % 1_000_000;
  return String(code).padStart(6, '0');
}

async function member(call: Caller, sent: string[], email: string): Promise<string> {
  const before = sent.length;
  const credentials = { email, password: 'correct horse battery', timeZone: 'UTC' };
  expect((await call('POST', '/v1/app/auth/sign-up', undefined, credentials)).status).toBe(202);
  const raw = sent[before];
  if (!raw) throw new Error('expected the confirmation mail');
  const parsed = JSON.parse(raw) as { Text?: string };
  const confirmToken = /confirmar#([\w-]+)/u.exec(parsed.Text ?? '')?.[1];
  if (!confirmToken) throw new Error('expected a confirmation token');
  expect((await call('POST', '/v1/app/auth/confirm', undefined, { token: confirmToken })).status).toBe(200);
  const signed = await call('POST', '/v1/app/auth/sign-in', undefined, credentials);
  const body = await signed.json() as { accessToken?: string };
  if (!body.accessToken) throw new Error('expected an access token');
  return body.accessToken;
}

async function catalogLinks(database: Sequelize, foodId: string): Promise<number> {
  const [rows] = await database.query(
    'SELECT count(*)::int AS total FROM food_catalog_links WHERE food_id = :foodId',
    { replacements: { foodId } },
  );
  const total = (rows as { total: number | string }[])[0]?.total;
  return Number(total ?? 0);
}

describe('coach routes', () => {
  it('estimates, ranks, writes, and closes through the API (XNU-114, XNU-129, XNU-132, XNU-118)', async () => {
    const database: Sequelize = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    const sent: string[] = [];
    const container = new Container(env, () => database, async (_url, init) => {
      sent.push(String(init.body));
      return new Response('{}', { status: 200 });
    });
    const server = container.server().create();
    const base = await listen(server);
    const call: Caller = (method, path, token, body) => fetch(`${base}${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    try {
      const token = await member(call, sent, 'nina@example.com');
      const estimated = await call('POST', '/v1/app/cycle-estimate', token, {
        doseText: '500 mcg',
        frequencyText: 'daily',
        durationText: '28 days',
        vialText: '10 mg',
        priceUsd: 50,
      });
      expect(estimated.status).toBe(201);
      const estimateBody = await estimated.json() as {
        low?: { amountMg: string };
        notice?: string;
      };
      expect(estimateBody.low?.amountMg).toBe('14');
      expect(estimateBody.notice).toBe('not-an-offer-or-member-dose');
      const omitted = await call('POST', '/v1/app/cycle-estimate', token, {
        doseText: '500 mcg', frequencyText: 'daily', durationText: '28 days', vialText: '10 mg',
      });
      expect(await omitted.json()).toMatchObject({ status: 'omitted', reason: 'missing-price' });
      const preview = await call('POST', '/v1/app/cycle-estimate/preview', token, {
        doseText: '500 mcg/day', frequencyText: 'Daily', durationText: '4 weeks', vialText: '10 mg', priceUsd: 50,
      });
      expect(preview.status).toBe(200);
      expect(await preview.json()).toMatchObject({ status: 'estimated', low: { amountMg: '14' } });
      const previewOmitted = await call('POST', '/v1/app/cycle-estimate/preview', token, {
        doseText: '500 mcg', frequencyText: 'daily', vialText: '10 mg', priceUsd: 50,
      });
      expect(await previewOmitted.json()).toMatchObject({ status: 'omitted', reason: 'missing-duration' });
      expect((await call('POST', '/v1/app/cycle-estimate/preview', token, { priceUsd: '50' })).status)
        .toBe(400);
      const board = await call('GET', '/v1/app/cycle-estimate', token);
      expect(board.status).toBe(200);
      expect(await board.json()).toMatchObject({ compounds: [], protocols: [], stacks: [] });
      const saved = await call('GET', '/v1/app/cycle-estimates', token);
      expect(saved.status).toBe(200);
      const savedBody = await saved.json() as { estimates: { lowAmountMg: string }[] };
      expect(savedBody.estimates[0]?.lowAmountMg).toBe('14');

      const rank = await call('GET', '/v1/app/training/rank', token);
      expect(rank.status).toBe(200);
      expect(await rank.json()).toEqual({ rows: [] });

      const written = await call('POST', '/v1/app/posts', token, {
        area: 'looksmaxxing', title: 'Nota', body: 'Sem vendedor.',
      });
      expect(written.status).toBe(201);
      const listed = await call('GET', '/v1/app/posts?area=looksmaxxing', token);
      const posts = await listed.json() as { posts: { title: string }[] };
      expect(posts.posts[0]?.title).toBe('Nota');
      expect(JSON.stringify(posts)).not.toMatch(/affiliate|vendor|offer/iu);

      // Agachamento now comes with the catalog, so an unknown name stands for the missing row.
      const missingVideo = await call('GET', '/v1/public/exercises/desconhecido/video');
      expect(missingVideo.status).toBe(404);

      const hash = await hashPassword('operator long password');
      await database.query(
        `INSERT INTO operators (id, email, password_hash, roles)
         VALUES (:id, 'editor@example.com', :hash, ARRAY['catalog editor'])`,
        { replacements: { id: editorId, hash } },
      );
      const signed = await call('POST', '/v1/admin/auth/sign-in', undefined, {
        email: 'editor@example.com', password: 'operator long password',
      });
      const editor = await signed.json() as { token?: string };
      expect(editor.token).toBeTruthy();

      const signedAgain = await call('POST', '/v1/app/auth/sign-in', undefined, {
        email: 'nina@example.com', password: 'correct horse battery',
      });
      const secondBody = await signedAgain.json() as { accessToken?: string };
      if (!secondBody.accessToken) throw new Error('expected a second session');
      const secondPosts = await call('GET', '/v1/app/posts?area=looksmaxxing', secondBody.accessToken);
      const secondList = await secondPosts.json() as { posts: { title: string }[] };
      expect(secondList.posts[0]?.title).toBe('Nota');

      // 011: the texts are the account's own; another member never lists them.
      const outsider = await member(call, sent, 'outsider@example.com');
      const outsiderPosts = await call('GET', '/v1/app/posts?area=looksmaxxing', outsider);
      expect(await outsiderPosts.json()).toEqual({ posts: [] });

      const created = await written.json() as { id: string; createdAt: string };
      const postPath = `/v1/app/posts/${created.id}`;
      expect((await call('PATCH', postPath, token, { title: 'Sem texto' })).status).toBe(400);
      expect((await call('PATCH', postPath, token, { title: ' ', body: 'x' })).status).toBe(400);
      expect((await call('DELETE', postPath, outsider)).status).toBe(404);
      const revised = await call('PATCH', `/v1/app/posts/${created.id}`, token, {
        title: 'Nota nova', body: 'Sem vendedor.',
      });
      expect(revised.status).toBe(200);
      const revisedBody = await revised.json() as { title: string; createdAt: string };
      expect(revisedBody.title).toBe('Nota nova');
      expect(revisedBody.createdAt.slice(0, 19)).toBe(created.createdAt.slice(0, 19));
      expect((await call('PATCH', `/v1/app/posts/${created.id}`, outsider, {
        title: 'Não', body: 'Não',
      })).status).toBe(404);
      expect((await call('DELETE', `/v1/app/posts/${created.id}`, token)).status).toBe(204);
      expect(await (await call('GET', '/v1/app/posts?area=looksmaxxing', token)).json())
        .toEqual({ posts: [] });

      const foods = new PostgresFoodStore(database);
      const foodId = foods.nextId();
      await foods.save(new Food({
        id: foodId,
        namePt: 'Whey',
        nameEn: null,
        category: 'Suplementos',
        retired: false,
        flags: [],
        servingUnit: 'scoop',
        servingSizeGrams: 30,
        servingMarkedDefault: false,
        snapshotServingUnit: 'scoop',
        snapshotServingSizeGrams: 30,
        confirmedFields: [],
        snapshot: { calories: 110, protein: 25 },
        working: { calories: 110, protein: 25 },
      }));
      expect((await call('POST', '/v1/app/nutrition/diary', token, {
        foodId, quantity: 1, unit: 'scoop',
      })).status).toBe(201);
      expect(await catalogLinks(database, foodId)).toBe(0);
      const diary = await call('GET', '/v1/app/nutrition/diary', secondBody.accessToken);
      const diaryBody = await diary.json() as { entries: { foodId: string }[] };
      expect(diaryBody.entries.some((entry) => entry.foodId === foodId)).toBe(true);

      const part = token.split('.')[1];
      if (!part) throw new Error('expected a token payload');
      const account = (JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as { sub: string }).sub;
      const sessionId = 'abababab-abab-4bab-8bab-abababababab';
      await database.query(
        `INSERT INTO training_sessions (id, account_id, status, local_day, completed_at)
         VALUES (:id, :account, 'completed', '2026-12-08', now())`,
        { replacements: { id: sessionId, account } },
      );
      const history = await call('GET', '/v1/app/training/history', secondBody.accessToken);
      expect(await history.text()).toContain(sessionId);
      const ranked = await call('GET', '/v1/app/training/rank', secondBody.accessToken);
      const rankedRows = await ranked.json() as {
        rows: { accountId: string; completedSessions: number; reactionCount: number }[];
      };
      expect(rankedRows.rows.find((row) => row.accountId === account)).toMatchObject({
        completedSessions: 1,
        reactionCount: 0,
      });

      expect((await call('POST', '/v1/app/cycle-estimate', token, { priceUsd: '50' })).status).toBe(400);
      expect((await call('GET', '/v1/app/training/rank')).status).toBe(401);
      expect((await call('POST', '/v1/app/posts', token, { area: 'blog', title: '', body: 'x' })).status)
        .toBe(400);
      expect((await call('POST', '/v1/app/posts', token, { area: 'nope' })).status).toBe(400);
      const blog = await call('GET', '/v1/app/posts?area=blog', token);
      expect(blog.status).toBe(200);

      if (!editor.token) throw new Error('expected an editor token');
      const productId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
      const categoryId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
      const exerciseId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
      await database.query(
        `INSERT INTO product_categories (id, slug, name_en, name_pt)
         VALUES (:id, 'pep', 'Peptides', 'Peptídeos')`,
        { replacements: { id: categoryId } },
      );
      await database.query(
        `INSERT INTO products (id, slug, name, type, category_id, lifecycle)
         VALUES (:id, 'sample', 'Sample', 'peptide', :categoryId, 'published')`,
        { replacements: { id: productId, categoryId } },
      );
      // The spec 016 catalog already holds this name; the test row takes its place.
      await database.query("DELETE FROM library_exercises WHERE normalized_name = 'agachamento'");
      await database.query(
        `INSERT INTO library_exercises (id, name, normalized_name)
         VALUES (:id, 'Agachamento', 'agachamento')`,
        { replacements: { id: exerciseId } },
      );
      expect((await call('POST', `/v1/admin/products/${productId}/citations`, editor.token, {})).status)
        .toBe(400);
      expect((await call('GET', `/v1/admin/products/${productId}/citations`)).status).toBe(401);
      const recorded = await call('POST', `/v1/admin/products/${productId}/citations`, editor.token, {
        citations: [
          {
            chemicalKey: null,
            citationClass: 'pubmed',
            title: '',
            year: null,
            journal: null,
            publicId: null,
            fact: 'measured',
            pubchemCid: null,
          },
          {
            chemicalKey: 'CID-9',
            citationClass: 'community',
            title: 'Nota',
            year: null,
            journal: null,
            publicId: null,
            fact: 'a report',
            pubchemCid: null,
          },
        ],
      });
      expect(recorded.status).toBe(200);
      const memberCitations = await call('GET', `/v1/app/products/${productId}/citations`, token);
      expect(memberCitations.status).toBe(200);
      const publicCitations = await call('GET', `/v1/public/products/${productId}/citations`);
      expect(await publicCitations.json()).toMatchObject({
        citations: [{ chemicalKey: 'CID-9', labeledCommunity: true }],
      });
      const listedCitations = await call('GET', `/v1/admin/products/${productId}/citations`, editor.token);
      expect(listedCitations.status).toBe(200);

      const videoBytes = Buffer.from([1]);
      const videoHash = createHash('sha256').update(videoBytes).digest('hex');
      expect((await call('POST', `/v1/admin/exercises/${exerciseId}/video`, editor.token, {})).status)
        .toBe(400);
      const mismatch = await call('POST', `/v1/admin/exercises/${exerciseId}/video`, editor.token, {
        contentType: 'video/webm', sha256: 'ab'.repeat(32), bodyBase64: videoBytes.toString('base64'),
      });
      expect(mismatch.status).toBe(400);
      const storedVideo = await call('POST', `/v1/admin/exercises/${exerciseId}/video`, editor.token, {
        contentType: 'video/webm', sha256: videoHash, bodyBase64: videoBytes.toString('base64'),
      });
      expect(storedVideo.status).toBe(201);
      expect((await call('GET', `/v1/app/exercises/${exerciseId}/video`, token)).status).toBe(200);
      const published = await call('GET', '/v1/public/exercises/agachamento/video');
      expect(published.status).toBe(200);

      const missingFood = '00000000-0000-4000-8000-000000000099';
      expect((await call('POST', `/v1/admin/nutrition/foods/${foodId}/calories`, editor.token, { calories: -1 })).status).toBe(400);
      expect((await call('POST', `/v1/admin/nutrition/foods/${missingFood}/calories`, editor.token, { calories: 80 })).status).toBe(404);
      expect((await call('POST', `/v1/admin/nutrition/foods/${foodId}/calories`, editor.token, { calories: 80 })).status).toBe(200);
      expect((await call('PUT', `/v1/admin/nutrition/foods/${foodId}/catalog-product`, editor.token, { productId: 'nope' })).status).toBe(400);
      expect((await call('PUT', `/v1/admin/nutrition/foods/${foodId}/catalog-product`, editor.token, {
        productId,
      })).status).toBe(200);
      expect(await catalogLinks(database, foodId)).toBe(0);
      expect((await call('POST', '/v1/app/nutrition/diary', token, {
        foodId, quantity: 1, unit: 'scoop',
      })).status).toBe(201);
      expect(await catalogLinks(database, foodId)).toBe(1);
      expect((await call('PUT', `/v1/admin/nutrition/foods/${foodId}/catalog-product`, editor.token, {
        productId: null,
      })).status).toBe(200);
      expect((await call('POST', '/v1/app/nutrition/diary', token, {
        foodId, quantity: 1, unit: 'scoop',
      })).status).toBe(201);
      expect(await catalogLinks(database, foodId)).toBe(1);

      const supportId = '00000000-0000-4000-8000-000000000722';
      await database.query(
        `INSERT INTO operators (id, email, password_hash, roles)
         VALUES (:id, 'agent@example.com', :hash, ARRAY['support'])`,
        { replacements: { id: supportId, hash } },
      );
      expect((await call('DELETE', `/v1/admin/accounts/${account}`)).status).toBe(401);
      expect((await call('DELETE', `/v1/admin/accounts/${account}`, editor.token)).status).toBe(403);
      const enrollAnswer = await call('POST', '/v1/admin/auth/sign-in', undefined, {
        email: 'agent@example.com', password: 'operator long password',
      });
      const enroll = await enrollAnswer.json() as { ticket?: string; secret?: string };
      if (!enroll.ticket || !enroll.secret) throw new Error('expected a support enrollment');
      const enrolled = await call('POST', '/v1/admin/auth/enroll', undefined, {
        ticket: enroll.ticket, code: totp(enroll.secret, new Date()),
      });
      const support = await enrolled.json() as { token?: string };
      if (!support.token) throw new Error('expected a support token');
      const missingAccount = '00000000-0000-4000-8000-000000000098';
      expect((await call('DELETE', `/v1/admin/accounts/${missingAccount}`, support.token)).status)
        .toBe(404);

      expect((await call('DELETE', '/v1/app/account', token)).status).toBe(400);
      const refused = await call('DELETE', '/v1/app/account', token, {
        password: 'incorrect password',
      });
      expect(refused.status).toBe(403);
      expect(await refused.json()).toMatchObject({ code: 'reauth_failed' });
      const closed = await call('DELETE', '/v1/app/account', token, {
        password: 'correct horse battery',
      });
      expect(closed.status).toBe(200);
      expect(await closed.json()).toMatchObject({ deletedGroup: true, ownerAccountId: null });
    } finally {
      await new Promise((resolve) => { server.close(resolve); });
      await container.close();
    }
  });
});
