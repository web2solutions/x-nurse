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

const report = Buffer.from(
  '%PDF-1.4\n1 0 obj << /Length 1 >>\nstream\n'
  + 'BT (Colesterol total: 185 mg/dL) Tj ET\nBT (Coleta 2026-12-10) Tj ET\n'
  + 'endstream\nendobj\n',
  'latin1',
);

function listen(server: Server): Promise<string> {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolve(`http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`);
    });
  });
}

// 001/FR-040, AC-040.2, AC-040.3 (XNU-176): the sealed lab result proposal routes — upload,
// keep, confirm with the origin recorded, discard, and the job-secret expiry sweep.
describe('lab proposal routes (001/FR-040, decision 0019 item 19)', () => {
  it('runs the proposal lifecycle and the expiry sweep', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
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
      const confirmToken = /confirmar#([\w-]+)/u.exec(JSON.parse(sent.at(-1)!).Text as string)![1];
      await call('POST', '/v1/app/auth/confirm', undefined, { token: confirmToken });
      const signed = await call('POST', '/v1/app/auth/sign-in', undefined, {
        email: 'dono@example.com', password: 'correct horse battery',
      });
      const token = signed.body.accessToken as string;
      const progress = await call('GET', '/v1/app/progress', token);
      const memberId = progress.body.memberId as string;

      // Nothing yet; validation first (001/FR-040).
      expect((await call('GET', '/v1/app/exam-proposals')).status).toBe(401);
      expect((await call('GET', '/v1/app/exam-proposals', token)).body)
        .toMatchObject({ proposals: [] });
      expect((await call('POST', '/v1/app/exam-proposals', token, { memberId })).status).toBe(400);
      const wrongType = await call('POST', '/v1/app/exam-proposals', token, {
        memberId, source: 'pdf', file: { contentType: 'image/png', dataBase64: report.toString('base64') },
      });
      expect(wrongType.status).toBe(400);
      // An unknown member and an oversized file are refused (001/FR-040, 012/FR-001).
      expect((await call(
        'GET',
        '/v1/app/exam-proposals?memberId=00000000-0000-4000-8000-000000000099',
        token,
      )).status).toBe(404);
      const huge = Buffer.alloc(5 * 1024 * 1024 + 1, 7);
      const tooBig = await call('POST', '/v1/app/exam-proposals', token, {
        memberId, source: 'pdf', file: { contentType: 'application/pdf', dataBase64: huge.toString('base64') },
      });
      expect(tooBig.status).toBe(413);

      // The upload becomes a sealed proposal with the values the backend read (AC-040.2).
      const created = await call('POST', '/v1/app/exam-proposals', token, {
        memberId, source: 'pdf', file: { contentType: 'application/pdf', dataBase64: report.toString('base64') },
      });
      expect(created.status).toBe(201);
      expect(created.body).toMatchObject({
        source: 'pdf',
        collectedOn: '2026-12-10',
        values: [{ analyte: 'Colesterol total', value: '185', unit: 'mg/dL' }],
      });
      const proposalId = created.body.id as string;
      const fiveDaysMs = 5 * 24 * 60 * 60 * 1000;
      const createdAt = Date.parse(created.body.createdAt as string);
      const expiresAt = Date.parse(created.body.expiresAt as string);
      expect(expiresAt - createdAt).toBe(fiveDaysMs);
      // Nothing became a result.
      expect((await call('GET', '/v1/app/exams', token)).body).toMatchObject({ results: [] });
      const listed = await call('GET', '/v1/app/exam-proposals', token);
      expect((listed.body.proposals as unknown[]).length).toBe(1);

      // A malformed confirm payload fails validation before the domain runs (001/FR-040).
      expect((await call('POST', `/v1/app/exam-proposals/${proposalId}/confirm`, token, {})).status)
        .toBe(400);

      // The testosterone unit rule guards the confirm (012/FR-020).
      const badUnit = await call('POST', `/v1/app/exam-proposals/${proposalId}/confirm`, token, {
        collectedOn: '2026-12-10',
        values: [{ analyte: 'Testosterona total', value: '6', unit: 'mg/dL' }],
      });
      expect(badUnit).toEqual({ status: 409, body: { code: 'unit_not_allowed', fields: [] } });

      // Confirming stores the result with the proposal origin and deletes the proposal.
      const confirmed = await call('POST', `/v1/app/exam-proposals/${proposalId}/confirm`, token, {
        collectedOn: '2026-12-10',
        values: [{ analyte: 'Colesterol total', value: '185', unit: 'mg/dL' }],
      });
      expect(confirmed.status).toBe(200);
      expect(confirmed.body).toMatchObject({ origin: 'proposal', source: 'pdf' });
      expect((await call('GET', '/v1/app/exam-proposals', token)).body)
        .toMatchObject({ proposals: [] });
      const results = await call('GET', '/v1/app/exams', token);
      expect(results.body).toMatchObject({ results: [{ origin: 'proposal' }] });

      // Discard removes the proposal and its file.
      const second = await call('POST', '/v1/app/exam-proposals', token, {
        memberId, source: 'pdf', file: { contentType: 'application/pdf', dataBase64: report.toString('base64') },
      });
      expect((await call('DELETE', '/v1/app/exam-proposals/none', token)).status).toBe(404);
      expect((await call('DELETE', `/v1/app/exam-proposals/${second.body.id}`, token)).status).toBe(204);
      expect((await call('GET', '/v1/app/exam-proposals', token)).body)
        .toMatchObject({ proposals: [] });

      // The expiry sweep runs with the job secret only (AC-040.3, 002/FR-022).
      const third = await call('POST', '/v1/app/exam-proposals', token, {
        memberId, source: 'pdf', file: { contentType: 'application/pdf', dataBase64: report.toString('base64') },
      });
      await database.query(
        'UPDATE lab_result_proposals SET expires_at = :past WHERE id = :id',
        { replacements: { past: new Date('2026-12-01T00:00:00Z'), id: third.body.id } },
      );
      expect((await call('POST', '/v1/jobs/exam-proposal-expiry', undefined, {})).status).toBe(401);
      const swept = await call('POST', '/v1/jobs/exam-proposal-expiry', env.JOB_SECRET, {});
      expect(swept.status).toBe(200);
      expect(swept.body).toMatchObject({ affected: 1, failures: 0 });
      expect((await call('GET', '/v1/app/exam-proposals', token)).body)
        .toMatchObject({ proposals: [] });
      // The live proposal is untouched by the next run.
      const fourth = await call('POST', '/v1/app/exam-proposals', token, {
        memberId, source: 'pdf', file: { contentType: 'application/pdf', dataBase64: report.toString('base64') },
      });
      expect(fourth.status).toBe(201);
      const again = await call('POST', '/v1/jobs/exam-proposal-expiry', env.JOB_SECRET, {});
      expect(again.body).toMatchObject({ affected: 0 });
      expect((await call('GET', '/v1/app/exam-proposals', token)).body)
        .toMatchObject({ proposals: [{ id: fourth.body.id }] });
      // The backoffice read of scheduled work lists the sweep (002/FR-022).
    } finally {
      await new Promise((resolve) => { server.close(resolve); });
      await container.close();
    }
  }, 120_000);
});
