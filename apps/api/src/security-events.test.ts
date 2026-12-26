import { describe, expect, it } from 'bun:test';
import { appAuthPaths, adminAuthPaths } from '@x-nurse/contracts';
import SecurityEvents from './security-events';

describe('002/FR-032 T-141 security events', () => {
  it('AC-032.1 logs a stable account pseudonym and server context without submitted secrets', async () => {
    const lines: string[] = [];
    const events = new SecurityEvents('key', async () => { throw new Error('unexpected'); });
    const record = (line: string) => { lines.push(line); };
    const body = { email: 'Person@example.test', password: 'not-for-logs', code: 'secret-value' };
    await events.record(record, 'trace-001', '192.0.2.1', appAuthPaths.signIn, body, { status: 401, body: {} });
    await events.record(record, 'trace-002', '192.0.2.1', appAuthPaths.signIn, {
      email: 'person@example.test',
    }, { status: 200, body: { email: 'person@example.test', accessToken: 'private-value' } });
    expect(lines).toHaveLength(2);
    const first = JSON.parse(lines[0]!);
    expect(first).toMatchObject({
      correlationId: 'trace-001',
      message: 'sign_in_failed',
      fields: { address: '192.0.2.1', accountId: expect.stringMatching(/^[a-f0-9]{64}$/u) },
    });
    expect(JSON.parse(lines[1]!)).toMatchObject({
      message: 'sign_in_succeeded', fields: { accountId: first.fields.accountId },
    });
    expect(lines.join('')).not.toMatch(/example.test|not-for-logs|secret-value|private-value/u);
  });

  it('logs refused codes, denials and validation errors, without reporting a pending challenge as success', async () => {
    const lines: string[] = [];
    const events = new SecurityEvents('key', async () => {});
    const record = (line: string) => { lines.push(line); };
    const log = (path: string, status: number, body: unknown) => events.record(record, 'trace-123', '127.0.0.1', path, { code: 'hidden' }, { status, body });
    await log(adminAuthPaths.signIn, 200, { status: 'code_required' });
    await log(adminAuthPaths.signIn, 401, {});
    await log(adminAuthPaths.enroll, 401, {});
    await log('/route', 403, {});
    await log('/route', 400, {});
    await log('/route', 200, {});
    expect(lines.map((line) => JSON.parse(line).message)).toEqual([
      'factor_refused', 'factor_refused', 'access_denied', 'validation_failed',
    ]);
    expect(lines.join('')).not.toContain('hidden');
  });

  it('records a failed owner notice without propagating transport details or changing the denial', async () => {
    const lines: string[] = [];
    const events = new SecurityEvents('key', async () => { throw new Error('private-value'); });
    await events.record(
      (line) => { lines.push(line); },
      'trace-001',
      '127.0.0.1',
      appAuthPaths.renew,
      null,
      { status: 401, body: {}, security: { alert: 'renewal_reuse', accountId: 'internal-id' } },
    );
    expect(lines.map((line) => JSON.parse(line).message)).toEqual(['renewal_reuse', 'security_alert_failed']);
    expect(lines.join('')).not.toMatch(/private-value|internal-id/u);
  });
});

it('002/FR-032 uses server identity for Google and enrollment, ignoring extra input fields', async () => {
  const events = new SecurityEvents('key', async () => {});
  const ids: string[] = [];
  const write = (line: string) => { ids.push(JSON.parse(line).fields.accountId); };
  const body = { email: 'verified@example.test', status: 'signed_in' };
  const input = { email: 'untrusted@example.test' };
  await events.record(write, 'trace-001', '127.0.0.1', appAuthPaths.google, input, { status: 200, body });
  await events.record(write, 'trace-002', '127.0.0.1', adminAuthPaths.enroll, {}, { status: 200, body });
  await events.record(write, 'trace-003', '127.0.0.1', appAuthPaths.signIn, body, { status: 401, body: {} });
  await events.record(write, 'trace-004', '127.0.0.1', appAuthPaths.google, input, { status: 401, body: {} });
  expect(ids[0]).toMatch(/^[a-f0-9]{64}$/u);
  expect(ids).toEqual([ids[0]!, ids[0]!, ids[0]!, 'anonymous']);
});

it('002/T-141 a verified caller owns denial logs even when the body names another person', async () => {
  const events = new SecurityEvents('key', async () => {});
  const ids: string[] = [];
  const write = (line: string) => { ids.push(JSON.parse(line).fields.accountId); };
  const response = { status: 403, body: { code: 'denied' } };
  await events.record(write, 'trace-001', '127.0.0.1', '/private', {}, response, 'verified-1');
  await events.record(write, 'trace-002', '127.0.0.1', adminAuthPaths.removeFactor, { email: 'other' }, response, 'verified-1');
  await events.record(write, 'trace-003', '127.0.0.1', '/private', {}, response, 'verified-2');
  expect(ids[0]).toMatch(/^[a-f0-9]{64}$/u);
  expect(ids[0]).toBe(ids[1]);
  expect(ids[0]).not.toBe(ids[2]);
});
