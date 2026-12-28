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
import Application from './application';
import listenForTest from './listen-for-test';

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
  let application: Application;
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
    application = new Application(env, {
      open: () => database,
      fetch: async (_url, init) => {
        if (mailDown) {
          throw new Error('connection refused');
        }
        sent.push(JSON.parse(String(init.body)) as { Text: string });
        return new Response('{}', { status: 200 });
      },
    });
    base = await listenForTest(application);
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
    await application.stop();
  });

  it('025/AC-015.1 refuses public professional sign-up and invites a customer address', async () => {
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
    const customerAnswer = await inviteAddress('convidada@example.com');
    expect(customerAnswer.status).toBe(202);
    const answer = await inviteAddress(email);
    expect(answer.status).toBe(202);
    expect(await answer.json()).toEqual(await customerAnswer.json());
    expect(sent.at(-1)!.Text).toContain('/entrar');
    expect((await call('POST', '/v1/professional/password-link', undefined, {
      email: 'nobody@example.com',
    })).status).toBe(403);
    expect((await call('POST', '/v1/professional/password', undefined, {
      token: 'unused', password,
    })).status).toBe(403);

    // 032/FR-001: a customer account may take an address with a professional invitation.
    const taken = sent.length;
    await call('POST', '/v1/app/auth/sign-up', undefined, { email, password, timeZone: 'UTC' });
    expect(sent.slice(taken).some(({ Text }) => Text.includes('confirmar#'))).toBe(true);
  });

  it('021/AC-020.1 signs in as a customer and waits for the approval', async () => {
    expect((await call('POST', '/v1/app/auth/confirm', undefined, {
      token: linkToken('confirmar'),
    })).status).toBe(200);
    const signed = await call('POST', '/v1/app/auth/sign-in', undefined, {
      email, password,
    });
    expect(signed.status).toBe(200);
    token = (await signed.json() as { accessToken: string }).accessToken;
    expect((await call('POST', '/v1/professional/auth/sign-in', undefined, {
      email, password,
    })).status).toBe(403);

    const me = professionalMeSchema.parse(
      await (await call('GET', '/v1/professional/me', token)).json(),
    );
    expect(me).toMatchObject({ ...registration, status: 'pending' });
    const { token: invitation } = await invite(member, ['diary']);
    const accept = (bearer: string) => call('POST', '/v1/professional/invitations', bearer, {
      token: invitation,
    });
    expect((await accept(token)).status).toBe(403);

    // A customer without a registration opens nothing of the professional modules.
    expect((await call('GET', '/v1/professional/me', member)).status).toBe(404);
    expect((await call('GET', '/v1/professional/me')).status).toBe(401);
    expect((await call('GET', '/v1/app/nutrition/professionals', token)).status).toBe(200);
    expect((await call('GET', '/v1/admin/professionals', token)).status).toBe(401);
    expect((await call('GET', '/v1/admin/professionals', finance)).status).toBe(403);

    const listed = professionalListSchema.parse(
      await (await call('GET', '/v1/admin/professionals?status=pending', support)).json(),
    ).professionals;
    const row = listed.find((one) => one.email === email);
    expect(row).toMatchObject({ email });
    professionalId = row!.id;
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
    const waiting = await call('GET', '/v1/professional/pending', token);
    expect(waiting.status).toBe(200);
    expect(await waiting.json()).toEqual({
      pending: [{ id, name: expect.any(String) }],
    });
    expect((await call('GET', '/v1/professional/pending', member)).status).toBe(404);
    expect((await call('GET', '/v1/professional/pending')).status).toBe(401);

    const other = await customer('bruno@example.com');
    const confirm = (bearer: string) => (
      call('PUT', `/v1/app/nutrition/professionals/${id}/confirmation`, bearer, {})
    );
    expect((await confirm(other)).status).toBe(404);
    expect((await confirm(member)).status).toBeLessThan(300);
    expect(await (await call('GET', '/v1/professional/pending', token)).json()).toEqual({ pending: [] });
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
    expect((await call('DELETE', '/v1/app/nutrition/diary/00000000-0000-4000-8000-000000000099', token)).status)
      .toBe(404);
    expect((await call('PUT', `/v1/professional/people/${id}/diary`, token, {})).status)
      .toBeGreaterThanOrEqual(400);
    const foodId = '00000000-0000-4000-8000-000000000901';
    await database.query(
      `INSERT INTO foods (id, name_pt, name_en, category, retired, serving_unit, serving_size_grams)
       VALUES (:foodId, 'Arroz da cobertura', 'Coverage rice', 'Grãos', false, 'g', 100)
       ON CONFLICT (id) DO NOTHING`,
      { replacements: { foodId } },
    );
    const today = new Date().toISOString().slice(0, 10);
    const diaryWrite = await call('PUT', `/v1/professional/people/${id}/diary`, token, {
      localDay: today,
      mealSlot: 'lunch',
      eatenAt: null,
      items: [{
        foodId, ownFoodId: null, quantity: 100, unit: 'g',
      }],
    });
    expect(diaryWrite.status).toBe(201);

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
    expect((await call('PUT', `/v1/professional/people/${id}/diary`, token, {
      localDay: today,
      mealSlot: 'lunch',
      eatenAt: null,
      items: [{
        foodId, ownFoodId: null, quantity: 80, unit: 'g',
      }],
    })).status).toBe(404);
    expect((await call('PUT', `/v1/professional/people/${id}/plan`, token, {
      localDay: today,
      mealSlot: 'dinner',
      items: [{ foodId, ownFoodId: null, grams: 90 }],
    })).status).toBe(204);
    expect((await call('PUT', `/v1/professional/people/${id}/record`, token, {
      localDay: today,
      hunger: 3,
      energy: 4,
      digestion: 3,
      sleepHours: 7.5,
      note: 'Coverage check-in',
    })).status).toBe(204);
    expect((await call('PUT', `/v1/professional/people/${id}/body`, token, {
      localDay: today,
      weightKg: 78.4,
    })).status).toBe(204);
    expect((await call('PUT', `/v1/professional/people/${id}/body`, token, {
      localDay: today,
      measurement: { values: { waistCm: 81 }, manualBodyFatPercent: 15 },
    })).status).toBe(204);
    expect((await call('PUT', `/v1/professional/people/${id}/body`, token, {
      localDay: today,
    })).status).toBe(400);
    expect((await call('PUT', `/v1/professional/people/${id}/record`, token, {})).status).toBe(400);
    expect((await call('PUT', `/v1/professional/people/${id}/assessment`, token, {})).status)
      .toBe(400);
    expect((await call('PUT', `/v1/professional/people/${id}/plan`, token, {
      localDay: today,
      mealSlot: 'lunch',
      items: [{
        foodId: '00000000-0000-4000-8000-000000000000', ownFoodId: null, grams: 90,
      }],
    })).status).toBe(404);
    expect((await call('PUT', `/v1/professional/people/${id}/assessment`, token, {
      history: 'None',
      allergies: '',
      restrictions: '',
      routine: 'Walks',
      reason: 'Coverage',
    })).status).toBe(204);
    expect((await call('PUT', `/v1/professional/people/${id}/plan`, token, {
      localDay: '2020-01-01',
      mealSlot: 'lunch',
      items: [{ foodId, ownFoodId: null, grams: 90 }],
    })).status).toBe(400);

    const copy = nutritionExportSchema.parse(
      await (await call('GET', '/v1/app/nutrition/export', member)).json(),
    );
    expect(copy.professionalAccess.grants).toHaveLength(1);
    expect([...new Set(copy.professionalAccess.reads.map((read) => read.section))].sort())
      .toEqual(['assessment', 'body', 'diary', 'plan', 'record']);

    expect((await decide('suspended', 'Registro cassado no conselho.')).status).toBe(200);
    expect((await section(id, 'body')).status).toBe(403);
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
    const refused = await Promise.all(([
      ['POST', '/v1/professional/password-link'], ['POST', '/v1/professional/password'],
      ['POST', '/v1/professional/auth/sign-in'], ['POST', '/v1/professional/auth/enroll'],
    ] as [string, string][]).map(([method, path]) => call(method, path, undefined, {})));
    expect(refused.map(({ status }) => status)).toEqual(Array(4).fill(403));
    const answers = await Promise.all(([
      ['PUT', '/v1/professional/registration', token],
      ['POST', '/v1/professional/account/removal', token],
      ['POST', '/v1/professional/invitations', token],
      ['DELETE', `/v1/admin/professionals/${professionalId}/second-factor`, support],
    ] as [string, string, string?][]).map(([method, path, bearer]) => (
      call(method, path, bearer, {})
    )));
    expect(answers.map(({ status }) => status)).toEqual(Array(4).fill(400));
    expect((await call('PUT', '/v1/admin/professionals/not-an-id/decision', support, {
      status: 'approved', checked: registration,
    })).status).toBe(404);
    expect((await call('PUT', `/v1/admin/professionals/${professionalId}/decision`, finance, {
      status: 'approved', checked: registration,
    })).status).toBe(403);
  });

  it('033 a customer request stays pending and a second request is refused', async () => {
    const requester = await customer('pedido@example.com');
    const body = {
      name: 'Rita Alves',
      council: 'CRN',
      region: 'BR',
      registration: '44556',
      kind: 'nutritionist',
      country: 'BR',
      authority: 'CRN',
    };
    expect((await call('POST', '/v1/app/professional/request', requester, {})).status).toBe(400);
    expect((await call('POST', '/v1/app/professional/request', undefined, body)).status).toBe(401);
    expect((await call('POST', '/v1/app/professional/request', requester, {
      ...body, kind: 'wizard',
    })).status).toBe(400);
    const asked = await call('POST', '/v1/app/professional/request', requester, body);
    expect(asked.status).toBe(200);
    expect(professionalMeSchema.parse(await asked.json())).toMatchObject({
      name: 'Rita Alves', status: 'pending', kind: 'nutritionist',
    });
    expect((await call('GET', '/v1/app/nutrition/professionals', requester)).status).toBe(200);
    expect((await call('GET', '/v1/professional/people', requester)).status).toBe(403);
    expect((await call('GET', '/v1/professional/pending', requester)).status).toBe(403);
    expect((await call('POST', '/v1/app/professional/request', requester, body)).status).toBe(409);
  });

  it('032/FR-001 attaches an invitation when the customer confirms the address', async () => {
    const address = 'elisa@example.com';
    const signUp = (name: string) => call('POST', '/v1/admin/professional-invitations', support, {
      email: address,
      name,
      kind: 'nutritionist',
      country: 'BR',
      authority: 'CRN',
      registration: registration.registration,
    });
    await signUp('Outra Pessoa');
    await signUp('Elisa Reis');
    const [rows] = await database.query(
      'SELECT name FROM professional_accounts WHERE email = :address',
      { replacements: { address } },
    );
    expect(rows).toEqual([{ name: 'Elisa Reis' }]);
    const customerToken = await customer(address);
    const me = professionalMeSchema.parse(
      await (await call('GET', '/v1/professional/me', customerToken)).json(),
    );
    expect(me).toMatchObject({ name: 'Elisa Reis', status: 'pending' });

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
    expect((await call('POST', '/v1/app/auth/confirm', undefined, {
      token: confirmation,
    })).status).toBe(200);
    const signed = await call('POST', '/v1/app/auth/sign-in', undefined, {
      email: other, password,
    });
    const otherToken = (await signed.json() as { accessToken: string }).accessToken;
    expect(professionalMeSchema.parse(
      await (await call('GET', '/v1/professional/me', otherToken)).json(),
    )).toMatchObject({ email: other, status: 'pending' });
  });

  it('032/FR-001 refuses the former professional password routes', async () => {
    expect((await call('POST', '/v1/professional/password-link', undefined, { email })).status)
      .toBe(403);
    mailDown = true;
    const answer = await call('POST', '/v1/admin/professional-invitations', support, {
      email: 'mail-down@example.com',
      name: registration.name,
      kind: 'nutritionist',
      country: 'BR',
      authority: 'CRN',
      registration: registration.registration,
    });
    mailDown = false;
    expect(answer.status).toBe(202);
  });

  it('032/FR-008 keeps the customer session at professional sign-out', async () => {
    expect((await call('GET', '/v1/professional/me', token)).status).toBe(200);
    expect((await call('POST', '/v1/professional/auth/sign-out', token, {})).status).toBe(204);
    expect((await call('GET', '/v1/professional/me', token)).status).toBe(200);
  });

  it('032/FR-001 customer sign-in has no professional second factor', async () => {
    const signed = await call('POST', '/v1/app/auth/sign-in', undefined, { email, password });
    expect(signed.status).toBe(200);
    token = (await signed.json() as { accessToken: string }).accessToken;
    expect((await call('GET', '/v1/professional/me', token)).status).toBe(200);
  });

  it('033/AC-009.1 writes granted nutrition sections', async () => {
    const foodId = '00000000-0000-4000-8000-000000000903';
    const missingFood = '00000000-0000-4000-8000-000000000904';
    await database.query(
      `INSERT INTO foods (id, name_pt, name_en, category, retired, serving_unit, serving_size_grams)
       VALUES (:foodId, 'Arroz branco', 'White rice', 'Grãos', false, 'g', 100)`,
      { replacements: { foodId } },
    );
    await database.query(
      `INSERT INTO food_nutrients (food_id, nutrient, snapshot, working)
       VALUES (:foodId, 'calories', 130, 130),
              (:foodId, 'protein', 2.7, 2.7),
              (:foodId, 'carbohydrate', 28, 28),
              (:foodId, 'fat', 0.3, 0.3)`,
      { replacements: { foodId } },
    );
    const { token: invitation, grant } = await invite(member, [
      'diary', 'plan', 'record', 'body', 'assessment',
    ]);
    expect((await call('POST', '/v1/professional/invitations', token, { token: invitation })).status)
      .toBe(204);
    expect((await call(
      'PUT',
      `/v1/app/nutrition/professionals/${grant.id}/confirmation`,
      member,
      {},
    )).status).toBeLessThan(300);
    const today = new Date().toISOString().slice(0, 10);
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
    const write = (section: string, body: unknown) => (
      call('PUT', `/v1/professional/people/${grant.id}/${section}`, token, body)
    );
    const meal = {
      localDay: today,
      mealSlot: 'lunch',
      eatenAt: '12:30',
      items: [{
        foodId, ownFoodId: null, quantity: 100, unit: 'g' as const,
      }],
    };
    expect((await write('diary', {})).status).toBe(400);
    expect((await write('diary', {
      ...meal,
      items: [{
        foodId: missingFood, ownFoodId: null, quantity: 100, unit: 'g',
      }],
    })).status).toBe(404);
    await database.query(
      'UPDATE foods SET serving_marked_default = true WHERE id = :foodId',
      { replacements: { foodId } },
    );
    expect((await write('diary', {
      ...meal,
      items: [{
        foodId, ownFoodId: null, quantity: 1, unit: 'scoop',
      }],
    })).status).toBe(400);
    await database.query(
      'UPDATE foods SET serving_marked_default = false WHERE id = :foodId',
      { replacements: { foodId } },
    );
    const logged = await write('diary', meal);
    expect(logged.status).toBe(201);
    expect(await logged.json()).toEqual({ logged: 1 });
    expect((await write('plan', {})).status).toBe(400);
    expect((await write('plan', {
      localDay: '2020-01-01',
      mealSlot: 'lunch',
      items: [{ foodId, ownFoodId: null, grams: 120 }],
    })).status).toBe(400);
    expect((await write('plan', {
      localDay: tomorrow,
      mealSlot: 'lunch',
      items: [{ foodId: missingFood, ownFoodId: null, grams: 120 }],
    })).status).toBe(404);
    expect((await write('plan', {
      localDay: tomorrow,
      mealSlot: 'lunch',
      items: [{ foodId, ownFoodId: null, grams: 120 }],
    })).status).toBe(204);
    const [grantRows] = await database.query(
      'SELECT account_id FROM nutrition_grants WHERE id = :id',
      { replacements: { id: grant.id } },
    );
    const memberId = (grantRows as { account_id: string }[])[0]?.account_id;
    expect(memberId).toBeDefined();
    await database.query(
      `INSERT INTO plan_outcomes (account_id, local_day, meal_slot, outcome, entry_ids)
       VALUES (:memberId, :localDay, 'dinner', 'eaten', '[]'::jsonb)`,
      { replacements: { memberId, localDay: tomorrow } },
    );
    expect((await write('plan', {
      localDay: tomorrow,
      mealSlot: 'dinner',
      items: [{ foodId, ownFoodId: null, grams: 80 }],
    })).status).toBe(409);
    expect((await write('record', {})).status).toBe(400);
    expect((await write('record', {
      localDay: today,
      hunger: 3,
      energy: 4,
      digestion: 2,
      sleepHours: 7.5,
      note: 'Treino leve.',
    })).status).toBe(204);
    expect((await write('body', {})).status).toBe(400);
    expect((await write('body', {
      localDay: today,
      measurement: { values: { waistCm: 0 } },
    })).status).toBe(400);
    expect((await write('body', { localDay: today, weightKg: 72.5 })).status).toBe(204);
    expect((await write('body', {
      localDay: today,
      measurement: {
        values: { waistCm: 80, chestMm: 12 },
        manualBodyFatPercent: 14,
      },
    })).status).toBe(204);
    expect((await write('assessment', {})).status).toBe(400);
    expect((await write('assessment', {
      history: 'Sem restrição.',
      allergies: '',
      restrictions: 'Lactose',
      routine: 'Treino 4x',
      reason: 'Acompanhar o peso.',
    })).status).toBe(204);
    expect((await call(
      'PUT',
      '/v1/professional/people/00000000-0000-4000-8000-000000000099/diary',
      token,
      meal,
    )).status).toBe(404);
    expect((await call(
      'PUT',
      `/v1/app/nutrition/professionals/${grant.id}/sections`,
      member,
      { sections: ['body'] },
    )).status).toBeLessThan(300);
    expect((await write('diary', meal)).status).toBe(404);
  });

  it('032/FR-001 has no professional second factor and deletes the registration', async () => {
    const path = `/v1/admin/professionals/${professionalId}/second-factor`;
    const body = { reason: 'Perdeu o celular e confirmou os dados.' };
    // Customer sign-in replaced the professional second factor (032/FR-001).
    expect((await call('DELETE', path, finance, body)).status).toBe(403);
    expect((await call('DELETE', path, support, body)).status).toBe(409);
    expect((await call('GET', '/v1/professional/me', token)).status).toBe(200);
    const remove = (secret: string) => (
      call('POST', '/v1/professional/account/removal', token, { password: secret })
    );
    expect((await remove('another long password')).status).toBe(403);
    expect((await remove(password)).status).toBe(204);
    expect((await call('GET', '/v1/professional/me', token)).status).toBe(404);
    expect((await decide('suspended', 'A conta não existe mais.')).status).toBe(404);
  });

  it('032/FR-001 resends the customer sign-in link', async () => {
    const address = 'resend-invite@example.com';
    expect((await call('POST', '/v1/admin/professional-invitations', support, {
      email: address,
      name: registration.name,
      kind: 'nutritionist',
      country: 'BR',
      authority: 'CRN',
      registration: '99991',
    })).status).toBe(202);
    expect((await call('POST', '/v1/admin/professional-invitations/resend', support, {
      email: address,
    })).status).toBe(202);
    expect(sent.at(-1)!.Text).toContain('/entrar');
    expect(sent.at(-1)!.Text).not.toContain('/profissional/senha');
  });

  it('025/FR-015 refuses an expired invitation until the operator resends it', async () => {
    const address = 'expired-invite@example.com';
    expect((await call('POST', '/v1/admin/professional-invitations', support, {
      email: address,
      name: registration.name,
      kind: 'nutritionist',
      country: 'BR',
      authority: 'CRN',
      registration: '99992',
    })).status).toBe(202);
    await database.query(
      `UPDATE professional_accounts
          SET link_expires_at = now() - interval '1 hour'
        WHERE email = :email`,
      { replacements: { email: address } },
    );
    const access = await customer(address);
    expect((await call('GET', '/v1/professional/me', access)).status).toBe(404);
    expect((await call('POST', '/v1/admin/professional-invitations/resend', support, {
      email: address,
    })).status).toBe(202);
    expect((await call('GET', '/v1/professional/me', access)).status).toBe(200);
  });
});
