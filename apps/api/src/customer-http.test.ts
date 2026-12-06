import { AttemptLimit, type AccountResult } from '@x-nurse/application';
import { describe, expect, it } from 'vitest';
import { CustomerHttp } from './customer-http';

const now = new Date('2026-12-06T12:00:00.000Z');
const accountId = '33333333-3333-4333-8333-333333333333';
const ready: AccountResult = {
  status: 'ready',
  account: {
    accountId,
    email: 'ana@example.com',
    displayName: 'Ana',
    status: 'confirmation_required',
  },
};

class Recording {
  calls = 0;

  constructor(private readonly result: AccountResult | 'throw') {}

  async execute(): Promise<AccountResult> {
    this.calls += 1;
    if (this.result === 'throw') {
      throw new Error('secret-password');
    }
    return this.result;
  }
}

function http(registration: Recording, signingIn: Recording, limit = 10): CustomerHttp {
  return new CustomerHttp(registration, signingIn, new AttemptLimit(limit));
}

describe('customer http', () => {
  it('returns the stored account and refuses a canned id', async () => {
    const registration = new Recording(ready);
    const response = await http(registration, new Recording(ready)).register({
      email: 'ana@example.com',
      password: 'correct horse battery',
      displayName: 'Ana',
      timeZone: 'America/Sao_Paulo',
    }, 'pt', 'client', now);
    expect(response.status).toBe(201);
    expect(response.body).toEqual(ready.account);
    expect(JSON.stringify(response.body)).not.toContain('account-1');

    const canned = new Recording({
      status: 'ready',
      account: {
        accountId: 'account-1',
        email: 'ana@example.com',
        displayName: 'Ana',
        status: 'confirmation_required',
      },
    });
    const refused = await http(canned, new Recording(ready)).register({
      email: 'ana@example.com',
      password: 'correct horse battery',
      displayName: 'Ana',
      timeZone: 'UTC',
    }, 'en', 'other', now);
    expect(refused.status).toBe(500);
    expect(JSON.stringify(refused.body)).not.toContain('account-1');
    expect(refused.body).toEqual({
      code: 'invalid_response',
      message: 'invalid response',
      fields: [],
    });
  });

  it('stops checking the password after the attempt limit', async () => {
    const registration = new Recording(ready);
    const signingIn = new Recording({ status: 'rejected', code: 'rejected', fields: [] });
    const limited = http(registration, signingIn, 1);
    const body = {
      email: 'ana@example.com',
      password: 'correct horse battery',
      displayName: 'Ana',
      timeZone: 'UTC',
    };
    expect((await limited.register(body, 'en', 'client', now)).status).toBe(201);
    const blocked = await limited.signIn({
      email: 'ana@example.com',
      password: 'correct horse battery',
    }, 'pt', 'client', now);
    expect(blocked.status).toBe(429);
    expect(blocked.body).toMatchObject({ code: 'rate_limited' });
    expect(signingIn.calls).toBe(0);
  });

  it('hides internal errors and reports validation in the request locale', async () => {
    const broken = new Recording('throw');
    const failed = await http(broken, new Recording(ready)).register({
      email: 'ana@example.com',
      password: 'correct horse battery',
      displayName: 'Ana',
      timeZone: 'UTC',
    }, 'en', 'client', now);
    expect(failed.status).toBe(500);
    expect(JSON.stringify(failed.body)).not.toContain('secret-password');
    const invalid = await http(new Recording(ready), new Recording(ready)).signIn({}, 'pt', 'new', now);
    expect(invalid.status).toBe(400);
    expect(invalid.body).toMatchObject({
      code: 'validation_failed',
      message: 'Confira os campos destacados.',
    });
    const rejected = await http(
      new Recording(ready),
      new Recording({ status: 'rejected', code: 'rejected', fields: [] }),
    ).signIn({
      email: 'ana@example.com',
      password: 'wrong horse battery',
    }, 'en', 'fresh', now);
    expect(rejected.status).toBe(400);
    expect(rejected.body).toMatchObject({ code: 'rejected' });
    const fields = await http(
      new Recording({ status: 'rejected', code: 'validation_failed', fields: ['password'] }),
      new Recording(ready),
    ).register({
      email: 'ana@example.com',
      password: 'short',
      displayName: 'Ana',
      timeZone: 'UTC',
    }, 'en', 'fields', now);
    expect(fields.body).toMatchObject({ code: 'validation_failed', fields: ['password'] });
    const rated = await http(
      new Recording({ status: 'rejected', code: 'rate_limited', fields: [] }),
      new Recording(ready),
    ).register({
      email: 'ana@example.com',
      password: 'correct horse battery',
      displayName: 'Ana',
      timeZone: 'UTC',
    }, 'en', 'rated', now);
    expect(rated.status).toBe(429);
  });
});
