import type { Server } from 'node:http';
import { createHmac } from 'node:crypto';
import {
  afterAll, beforeAll, describe, expect, it,
} from 'bun:test';
import { hashPassword, migrateUp, migrationsDirectory } from '@x-nurse/adapters';
import { dryRunDatabase } from '@x-nurse/adapters/testing';
import {
  grantedSectionViewSchema, grantInvitationSchema, grantListSchema, grantReadListSchema,
  nutritionExportSchema,
  professionalListSchema, professionalMeSchema,
} from '@x-nurse/contracts';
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

const password = 'correct horse battery';
const email = 'nutri@example.com';
const registration = {
  name: 'Clara Lima', council: 'CRN', region: 'BR', registration: '12345',
};

function listen(server: Server): Promise<string> {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolve(`http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`);
    });
  });
}

function totp(secret: string, at: Date): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = [...secret].map((char) => alphabet.indexOf(char).toString(2).padStart(5, '0')).join('');
  const key = Buffer.from(bits.match(/.{8}/gu)!.map((byte) => Number.parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at.getTime() / 30_000)));
  const digest = createHmac('sha1', key).update(counter).digest();
  const code = (digest.readUInt32BE(digest.at(-1)! % 16) % 0x80000000) % 1_000_000;
  return String(code).padStart(6, '0');
}

describe('professional account and access (021/FR-020 to FR-028)', () => {
  let database: Sequelize;
  let container: Container;
  let server: Server;
  let base = '';
  let support = '';
  let finance = '';
  let member = '';
  let token = '';
  let professionalId = '';
  const sent: { To?: unknown; Text: string }[] = [];
  let mailDown = false;

  const call = (method: string, path: string, bearer?: string, body?: unknown) => (
    fetch(`${base}${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(bearer ? { authorization: `Bearer ${bearer}` } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
  );

  const linkToken = (path: string) => (
    new RegExp(`${path}#([\\w-]+)`, 'u').exec(sent.at(-1)!.Text)![1]!
  );

  const enrolled = async (area: string, address: string, secret: string) => {
    const started = await call('POST', `${area}/auth/sign-in`, undefined, {
      email: address, password: secret,
    });
    const step = await started.json() as { status: string; ticket: string; secret: string };
    expect(step.status).toBe('enroll');
    const answer = await call('POST', `${area}/auth/enroll`, undefined, {
      ticket: step.ticket, code: totp(step.secret, new Date()),
    });
    return (await answer.json() as { token: string }).token;
  };

  const customer = async (address: string) => {
    const credentials = { email: address, password, timeZone: 'UTC' };
    await call('POST', '/v1/app/auth/sign-up', undefined, credentials);
    await call('POST', '/v1/app/auth/confirm', undefined, { token: linkToken('confirmar') });
    const signed = await call('POST', '/v1/app/auth/sign-in', undefined, credentials);
    return (await signed.json() as { accessToken: string }).accessToken;
  };

  const invite = async (bearer: string, sections: string[]) => grantInvitationSchema.parse(
    await (await call('POST', '/v1/app/nutrition/professionals', bearer, {
      sections, periodDays: 90,
    })).json(),
  );

  const corrected = { ...registration, registration: '54321' };

  const decide = (status: string, reason?: string, checked: object = corrected) => call(
    'PUT',
    `/v1/admin/professionals/${professionalId}/decision`,
    support,
    { status, ...(status === 'approved' ? { checked } : { reason }) },
  );

  beforeAll(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    container = new Container(env, () => database, async (_url, init) => {
      if (mailDown) {
        throw new Error('connection refused');
      }
      sent.push(JSON.parse(String(init.body)) as { Text: string });
      return new Response('{}', { status: 200 });
    });
    server = container.server().create();
    base = await listen(server);
    const hash = await hashPassword('operator long password');
    await database.query(
      `INSERT INTO operators (id, email, password_hash, roles) VALUES
         (gen_random_uuid(), 'agent@example.com', :hash, ARRAY['support']),
         (gen_random_uuid(), 'finance@example.com', :hash, ARRAY['affiliate finance'])`,
      { replacements: { hash } },
    );
    support = await enrolled('/v1/admin', 'agent@example.com', 'operator long password');
    const signed = await call('POST', '/v1/admin/auth/sign-in', undefined, {
      email: 'finance@example.com', password: 'operator long password',
    });
    finance = (await signed.json() as { token: string }).token;
    member = await customer('ana@example.com');
  }, 60_000);

  afterAll(async () => {
    await new Promise((resolve) => { server.close(resolve); });
    await container.close();
  });

  it('answers the same for a new, a known, and a customer address', async () => {
    const signUp = (address: string) => call('POST', '/v1/professional/sign-up', undefined, {
      ...registration, email: address,
    });
    expect((await signUp('not-an-address')).status).toBe(400);
    expect((await signUp(email)).status).toBe(403);
    const invitations = '/v1/admin/professional-invitations';
    const inviteAddress = (address: string, actor = support) => call('POST', invitations, actor, {
      email: address,
      name: registration.name,
      kind: 'nutritionist',
      country: 'BR',
      authority: 'CRN',
      registration: registration.registration,
    });
    // 025/FR-015. Finance cannot create, resend or revoke a professional invitation.
    const sentBefore = sent.length;
    expect((await inviteAddress(email, finance)).status).toBe(403);
    expect((await call('POST', `${invitations}/resend`, finance, { email })).status).toBe(403);
    expect((await call('POST', `${invitations}/revoke`, finance, { email })).status).toBe(403);
    expect(sent).toHaveLength(sentBefore);
    const customerAnswer = await inviteAddress('Ana@example.com');
    expect(customerAnswer.status).toBe(202);
    expect(sent.at(-1)!.Text).toContain('another email');
    const answer = await inviteAddress(email);
    expect(answer.status).toBe(202);
    expect(await answer.json()).toEqual(await customerAnswer.json());
    const first = linkToken('senha');
    expect((await inviteAddress(email)).status).toBe(202);
    const second = linkToken('senha');
    expect(second).not.toBe(first);

    const before = sent.length;
    const unknown = await call('POST', '/v1/professional/password-link', undefined, {
      email: 'nobody@example.com',
    });
    expect(unknown.status).toBe(202);
    expect(sent.length).toBe(before);

    const save = (link: string, secret: string) => call(
      'POST',
      '/v1/professional/password',
      undefined,
      { token: link, password: secret },
    );
    expect((await save(second, 'short')).status).toBe(400);
    expect((await save(first, password)).status).toBe(400);
    expect((await save(second, password)).status).toBe(204);
    expect((await save(second, password)).status).toBe(400);

    // A new invitation for an active account sends a link without creating a second profile.
    const prior = sent.length;
    expect((await inviteAddress(email)).status).toBe(202);
    expect(sent).toHaveLength(prior + 1);
    expect(linkToken('senha')).not.toBe(second);

    // A customer account cannot take the address of a professional one.
    const taken = sent.length;
    await call('POST', '/v1/app/auth/sign-up', undefined, { email, password, timeZone: 'UTC' });
    expect(sent.slice(taken).some(({ Text }) => Text.includes('confirmar#'))).toBe(false);
  });

  it('asks for the second factor and for the approval', async () => {
    const wrong = await call('POST', '/v1/professional/auth/sign-in', undefined, {
      email, password: 'another long password',
    });
    expect(wrong.status).toBe(401);
    token = await enrolled('/v1/professional', email, password);
    const again = await call('POST', '/v1/professional/auth/sign-in', undefined, {
      email, password,
    });
    expect(await again.json()).toEqual({ status: 'code_required' });

    const me = professionalMeSchema.parse(
      await (await call('GET', '/v1/professional/me', token)).json(),
    );
    expect(me).toMatchObject({ ...registration, status: 'pending' });
    const { token: invitation } = await invite(member, ['diary']);
    const accept = (bearer: string) => call('POST', '/v1/professional/invitations', bearer, {
      token: invitation,
    });
    expect((await accept(token)).status).toBe(403);

    // A token of one audience opens nothing of another.
    expect((await call('GET', '/v1/professional/me', member)).status).toBe(401);
    expect((await call('GET', '/v1/professional/me')).status).toBe(401);
    expect((await call('GET', '/v1/app/nutrition/professionals', token)).status).toBe(401);
    expect((await call('GET', '/v1/admin/professionals', token)).status).toBe(401);
    expect((await call('GET', '/v1/admin/professionals', finance)).status).toBe(403);

    const listed = professionalListSchema.parse(
      await (await call('GET', '/v1/admin/professionals?status=pending', support)).json(),
    ).professionals;
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({ email, secondFactor: true });
    professionalId = listed[0]!.id;
    expect((await call('GET', '/v1/admin/professionals?status=x', support)).status).toBe(400);

    expect((await decide('refused')).status).toBe(400);
    expect((await decide('refused', 'Registro não encontrado no conselho.')).status).toBe(200);
    expect((await accept(token)).status).toBe(403);
    const answer = await call('PUT', '/v1/professional/registration', token, corrected);
    expect(professionalMeSchema.parse(await answer.json()))
      .toMatchObject({ status: 'pending', registration: '54321', reason: null });
    expect((await decide('suspended', 'Ainda não foi aprovado.')).status).toBe(409);
    // The desk still has the old number on the screen: what it did not see is not approved.
    expect((await decide('approved', undefined, registration)).status).toBe(409);
    expect((await decide('approved')).status).toBe(200);
    expect((await call('PUT', '/v1/professional/registration', token, registration)).status).toBe(409);
    expect((await accept(token)).status).toBe(204);
    expect((await accept(token)).status).toBe(400);

    const [rows] = await database.query(
      "SELECT count(*)::int AS steps FROM audit_events WHERE action = 'professionals:write' AND target LIKE 'professional:%'",
    );
    expect((rows as { steps: number }[])[0]!.steps).toBeGreaterThanOrEqual(3);
  });

  it('003/FR-018 filters professional decisions by target and dates for audit and CSV', async () => {
    const audit = '/v1/admin/audit';
    const filter = new URLSearchParams({
      target: professionalId, from: '2000-01-01', to: '2099-12-31', pageSize: '1',
    });
    const page = await call('GET', `${audit}?${filter}`, support);
    expect(page.status).toBe(200);
    const result = await page.json() as { entries: { target: string }[]; total: number };
    expect(result.entries).toHaveLength(1);
    expect(result.entries[0]!.target).toContain(professionalId);
    expect(result.total).toBeGreaterThan(1);
    const exported = await call('GET', `${audit}/export?${filter}`, support);
    expect(exported.status).toBe(200);
    const { csv } = await exported.json() as { csv: string };
    expect(csv.split(professionalId).length - 1).toBeGreaterThan(1);
    const invalid = await call('GET', `${audit}/export?to=2026-13-31&pageSize=-1`, support);
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toEqual({ code: 'validation_failed', fields: ['to', 'pageSize'] });
  });

  it('reads only what was confirmed, and records it', async () => {
    const section = (id: string, name: string, query = '') => (
      call('GET', `/v1/professional/people/${id}/${name}${query}`, token)
    );
    const grants = async () => grantListSchema.parse(
      await (await call('GET', '/v1/app/nutrition/professionals', member)).json(),
    ).grants;
    const [grant] = await grants();
    expect(grant).toMatchObject({
      state: 'accepted', professional: { name: 'Clara Lima', registration: '54321' },
    });
    const { id } = grant!;
    expect((await section(id, 'diary')).status).toBe(404);

    const other = await customer('bruno@example.com');
    const confirm = (bearer: string) => (
      call('PUT', `/v1/app/nutrition/professionals/${id}/confirmation`, bearer, {})
    );
    expect((await confirm(other)).status).toBe(404);
    expect((await confirm(member)).status).toBeLessThan(300);
    const diary = await section(id, 'diary');
    expect(diary.headers.get('cache-control')).toBe('no-store');
    const raw = await diary.text();
    expect(raw).not.toContain('memberId');
    const view = grantedSectionViewSchema.parse(JSON.parse(raw));
    expect(view.content).toMatchObject({ section: 'diary' });
    expect((await section(id, 'diary', '?from=2026-02-30')).status).toBe(400);
    const hidden = await Promise.all(
      ['assessment', 'plan', 'body', 'record', 'lab-results'].map((name) => section(id, name)),
    );
    expect(hidden.map(({ status }) => status)).toEqual([404, 404, 404, 404, 404]);
    expect((await section('00000000-0000-4000-8000-000000000099', 'diary')).status).toBe(404);
    expect((await call('DELETE', '/v1/app/nutrition/data', token)).status).toBe(401);
    expect((await call('PUT', `/v1/professional/people/${id}/diary`, token, {})).status)
      .toBeGreaterThanOrEqual(400);

    const sections = (values: string[]) => (
      call('PUT', `/v1/app/nutrition/professionals/${id}/sections`, member, { sections: values })
    );
    expect((await sections(['diary', 'diary'])).status).toBe(400);
    expect((await sections(['body', 'plan', 'record', 'assessment'])).status).toBeLessThan(300);
    expect((await section(id, 'diary')).status).toBe(404);
    const opened = await Promise.all(
      ['body', 'plan', 'record', 'assessment'].map(async (name) => (
        grantedSectionViewSchema.parse(await (await section(id, name)).json()).content.section
      )),
    );
    expect(opened).toEqual(['body', 'plan', 'record', 'assessment']);

    const copy = nutritionExportSchema.parse(
      await (await call('GET', '/v1/app/nutrition/export', member)).json(),
    );
    expect(copy.professionalAccess.grants).toHaveLength(1);
    expect(copy.professionalAccess.reads.map((read) => read.section).sort())
      .toEqual(['assessment', 'body', 'diary', 'plan', 'record']);

    expect((await decide('suspended', 'Registro cassado no conselho.')).status).toBe(200);
    expect((await section(id, 'body')).status).toBe(404);
    expect((await decide('approved')).status).toBe(200);
    expect((await section(id, 'body')).status).toBe(200);
    expect((await sections([])).status).toBeLessThan(300);
    expect((await section(id, 'body')).status).toBe(404);
    expect(await grants()).toEqual([]);
  });

  it('refuses an invitation for another member', async () => {
    const answer = await call('POST', '/v1/app/nutrition/professionals', member, {
      sections: ['diary'], periodDays: 90, memberId: '00000000-0000-4000-8000-000000000001',
    });
    expect(answer.status).toBe(400);
    expect((await call('POST', '/v1/app/nutrition/professionals', member, {
      sections: [], periodDays: 90,
    })).status).toBe(400);
    expect((await call('POST', '/v1/app/nutrition/professionals', member, {
      sections: ['diary'], periodDays: 365,
    })).status).toBe(400);
  });

  it('renews and ends an access, with the history for its member only', async () => {
    const root = '/v1/app/nutrition/professionals';
    const { token: invitation, grant } = await invite(member, ['diary']);
    expect((await call('POST', '/v1/professional/invitations', token, { token: invitation })).status)
      .toBe(204);
    const period = (bearer: string, id: string, periodDays: number) => (
      call('PUT', `${root}/${id}/period`, bearer, { periodDays })
    );
    // Only a confirmed access has a period to renew.
    expect((await period(member, grant.id, 30)).status).toBe(404);
    expect((await call('PUT', `${root}/${grant.id}/confirmation`, member, {})).status).toBeLessThan(300);
    expect((await period(member, grant.id, 31)).status).toBe(400);
    const other = await customer('carla@example.com');
    expect((await period(other, grant.id, 30)).status).toBe(404);
    expect((await period(member, 'not-an-id', 30)).status).toBe(404);
    expect((await period(member, grant.id, 30)).status).toBeLessThan(300);

    const reads = async (bearer: string) => grantReadListSchema.parse(
      await (await call('GET', '/v1/app/nutrition/professional-reads', bearer)).json(),
    ).reads;
    expect((await reads(member)).length).toBeGreaterThan(0);
    expect(await reads(other)).toEqual([]);
    expect((await call('DELETE', `${root}/${grant.id}`, other, {})).status).toBe(404);
    expect((await call('DELETE', `${root}/${grant.id}`, member, {})).status).toBeLessThan(300);
    expect((await call('GET', `/v1/professional/people/${grant.id}/diary`, token)).status).toBe(404);
  });

  it('refuses a body without what the route needs', async () => {
    const answers = await Promise.all(([
      ['POST', '/v1/professional/password-link'], ['POST', '/v1/professional/password'],
      ['POST', '/v1/professional/auth/sign-in'], ['POST', '/v1/professional/auth/enroll'],
      ['PUT', '/v1/professional/registration', token],
      ['POST', '/v1/professional/account/removal', token],
      ['POST', '/v1/professional/invitations', token],
      ['DELETE', `/v1/admin/professionals/${professionalId}/second-factor`, support],
    ] as [string, string, string?][]).map(([method, path, bearer]) => (
      call(method, path, bearer, {})
    )));
    expect(answers.map(({ status }) => status)).toEqual(Array(8).fill(400));
    const wrongCode = await call('POST', '/v1/professional/auth/enroll', undefined, {
      ticket: 'unknown', code: '000000',
    });
    expect(wrongCode.status).toBe(401);
    expect((await call('PUT', '/v1/admin/professionals/not-an-id/decision', support, {
      status: 'approved', checked: registration,
    })).status).toBe(404);
    expect((await call('PUT', `/v1/admin/professionals/${professionalId}/decision`, finance, {
      status: 'approved', checked: registration,
    })).status).toBe(403);
  });

  it('lets only a proven address block the other kind of account', async () => {
    const address = 'elisa@example.com';
    const signUp = (name: string) => call('POST', '/v1/admin/professional-invitations', support, {
      email: address,
      name,
      kind: 'nutritionist',
      country: 'BR',
      authority: 'CRN',
      registration: registration.registration,
    });
    const save = (link: string) => call('POST', '/v1/professional/password', undefined, {
      token: link, password,
    });
    // Somebody else typed the address: a later sign-up writes over that data.
    await signUp('Outra Pessoa');
    const first = linkToken('senha');
    await signUp('Elisa Reis');
    const second = linkToken('senha');
    expect((await save(first)).status).toBe(400);
    const [rows] = await database.query(
      'SELECT name FROM professional_accounts WHERE email = :address',
      { replacements: { address } },
    );
    expect(rows).toEqual([{ name: 'Elisa Reis' }]);

    // Nobody proved it yet, so a customer still signs up, and then the old link is refused.
    expect(await customer(address)).toBeString();
    expect((await save(second)).status).toBe(400);

    // The other way around: the professional proves the address before the customer does.
    const other = 'dora@example.com';
    await call('POST', '/v1/app/auth/sign-up', undefined, {
      email: other, password, timeZone: 'UTC',
    });
    const confirmation = linkToken('confirmar');
    await call('POST', '/v1/admin/professional-invitations', support, {
      email: other,
      name: registration.name,
      kind: 'nutritionist',
      country: 'BR',
      authority: 'CRN',
      registration: registration.registration,
    });
    expect((await save(linkToken('senha'))).status).toBe(204);
    const confirmed = await call('POST', '/v1/app/auth/confirm', undefined, {
      token: confirmation,
    });
    expect(confirmed.status).toBeGreaterThanOrEqual(400);
  });

  it('refuses a common password and hides a mail outage', async () => {
    const asked = () => call('POST', '/v1/professional/password-link', undefined, { email });
    expect((await asked()).status).toBe(202);
    const breached = await call('POST', '/v1/professional/password', undefined, {
      token: linkToken('senha'), password: 'passwordpassword',
    });
    expect(breached.status).toBe(400);
    expect(await breached.json()).toMatchObject({ code: 'password_breached' });
    mailDown = true;
    const answer = await asked();
    mailDown = false;
    expect(answer.status).toBe(202);
  });

  it('ends the session at the sign-out', async () => {
    await database.query('UPDATE professional_accounts SET totp_secret_sealed = NULL');
    const started = await call('POST', '/v1/professional/auth/sign-in', undefined, {
      email, password,
    });
    const enrollment = await started.json() as { status: string; ticket: string; secret: string };
    expect(enrollment.status).toBe('enroll');
    const enrolledAnswer = await call('POST', '/v1/professional/auth/enroll', undefined, {
      ticket: enrollment.ticket, code: totp(enrollment.secret, new Date()),
    });
    const session = (await enrolledAnswer.json() as { token: string }).token;
    // 002/FR-030: a second-factor enrollment ends every other session of the account.
    expect((await call('GET', '/v1/professional/me', token)).status).toBe(401);
    const otherAnswer = await call('POST', '/v1/professional/auth/sign-in', undefined, {
      email,
      password,
      code: totp(enrollment.secret, new Date(Date.now() + 30_000)),
    });
    expect(otherAnswer.status).toBe(200);
    token = (await otherAnswer.json() as { token: string }).token;
    expect((await call('GET', '/v1/professional/me', session)).status).toBe(200);
    expect((await call('POST', '/v1/professional/auth/sign-out', session, {})).status).toBe(204);
    expect((await call('GET', '/v1/professional/me', session)).status).toBe(401);
    // The other session of the same account stays.
    expect((await call('GET', '/v1/professional/me', token)).status).toBe(200);
  });

  it('resets the second factor and deletes the account', async () => {
    const path = `/v1/admin/professionals/${professionalId}/second-factor`;
    const body = { reason: 'Perdeu o celular e confirmou os dados.' };
    expect((await call('DELETE', path, finance, body)).status).toBe(403);
    expect((await call('GET', '/v1/professional/me', token)).status).toBe(200);
    // Reset must end sessions even when delivery of the notification fails.
    mailDown = true;
    try {
      expect((await call('DELETE', path, support, body)).status).toBe(200);
    } finally {
      mailDown = false;
    }
    expect((await call('GET', '/v1/professional/me', token)).status).toBe(401);
    token = await enrolled('/v1/professional', email, password);
    const remove = (secret: string) => (
      call('POST', '/v1/professional/account/removal', token, { password: secret })
    );
    expect((await remove('another long password')).status).toBe(403);
    expect((await remove(password)).status).toBe(204);
    expect((await call('GET', '/v1/professional/me', token)).status).toBe(401);
    expect((await decide('suspended', 'A conta não existe mais.')).status).toBe(404);
  });
});
