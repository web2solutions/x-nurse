import type { Server } from 'node:http';
import { createHmac, randomUUID } from 'node:crypto';
import {
  afterAll, beforeAll, describe, expect, it,
} from 'bun:test';
import { hashPassword, migrateUp, migrationsDirectory } from '@x-nurse/adapters';
import { dryRunDatabase } from '@x-nurse/adapters/testing';
import { prescriptionBoardSchema } from '@x-nurse/contracts';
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
  return String((digest.readUInt32BE(digest.at(-1)! % 16) % 0x80000000) % 1_000_000).padStart(6, '0');
}

function accountId(token: string): string {
  return (JSON.parse(Buffer.from(token.split('.')[1]!, 'base64url').toString('utf8')) as { sub: string }).sub;
}

describe('prescription suggestions (025)', () => {
  let database: Sequelize;
  let container: Container;
  let server: Server;
  let base = '';
  let support = '';
  const sent: { Text: string }[] = [];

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

  const member = async (email: string) => {
    const credentials = { email, password, timeZone: 'UTC' };
    expect((await call('POST', '/v1/app/auth/sign-up', undefined, credentials)).status).toBe(202);
    const token = /confirmar#([\w-]+)/u.exec(sent.at(-1)!.Text)![1]!;
    expect((await call('POST', '/v1/app/auth/confirm', undefined, { token })).status).toBe(200);
    const signed = await call('POST', '/v1/app/auth/sign-in', undefined, credentials);
    return (await signed.json() as { accessToken: string }).accessToken;
  };

  const board = async (token: string) => prescriptionBoardSchema.parse(
    await (await call('GET', '/v1/app/prescriptions', token)).json(),
  );

  beforeAll(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    container = new Container(env, () => database, async (_url, init) => {
      sent.push(JSON.parse(String(init.body)) as { Text: string });
      return new Response('{}', { status: 200 });
    });
    server = container.server().create();
    base = await listen(server);
    const hash = await hashPassword('operator long password');
    await database.query(
      `INSERT INTO operators (id, email, password_hash, roles)
       VALUES (gen_random_uuid(), 'agent@example.com', :hash, ARRAY['support'])`,
      { replacements: { hash } },
    );
    const started = await call('POST', '/v1/admin/auth/sign-in', undefined, {
      email: 'agent@example.com', password: 'operator long password',
    });
    const step = await started.json() as { ticket: string; secret: string };
    const enrolled = await call('POST', '/v1/admin/auth/enroll', undefined, {
      ticket: step.ticket, code: totp(step.secret, new Date()),
    });
    support = (await enrolled.json() as { token: string }).token;
  }, 60_000);

  afterAll(async () => {
    await new Promise((resolve) => { server.close(resolve); });
    await container.close();
  });

  it('shows a suggestion and leaves records unchanged until the member accepts', async () => {
    const token = await member('rx-ana@example.com');
    const other = await member('rx-bia@example.com');
    expect((await call('PUT', '/v1/app/nutrition/settings', token, { goal: 'lose-fat' })).status).toBe(200);
    const birthYear = new Date().getUTCFullYear() - 30;
    expect((await call('PUT', '/v1/app/nutrition/profile', token, {
      biologicalSex: 'male', birthDay: `${birthYear}-01-15`, heightCm: 180, activity: 'sedentary',
    })).status).toBe(200);
    expect((await call('POST', '/v1/app/training/weight', token, { weightKg: 80 })).status).toBe(201);
    expect((await call('GET', '/v1/app/nutrition/target', token)).status).toBe(200);

    const beforeDiet = await (await call('GET', '/v1/app/nutrition/diets', token)).json();
    const first = await board(token);
    expect(first.notice).toContain('Ainda não foi aceita');
    const platform = first.suggestions.find((row) => row.authorKind === 'platform');
    expect(platform?.accepted).toBe(false);
    expect(platform?.body.dietSlug).toBe('low-carb');
    expect(platform?.body.dietSlug).not.toBe('detox');
    expect(JSON.stringify(platform?.body)).not.toContain('diagnos');
    const afterOpen = await (await call('GET', '/v1/app/nutrition/diets', token)).json();
    expect(afterOpen).toEqual(beforeDiet);

    expect((await call('POST', `/v1/app/prescriptions/${platform!.id}/accept`, token, {
      parts: ['dose'],
    })).status).toBe(409);
    const missing = await call('POST', `/v1/app/prescriptions/${platform!.id}/accept`, token, {
      parts: ['dose'],
    });
    expect(await missing.json()).toMatchObject({ code: 'missing_value', fields: ['doseText'] });

    expect((await call('POST', `/v1/app/prescriptions/${platform!.id}/accept`, token, {
      parts: ['nutrition'],
    })).status).toBe(200);
    const diets = await (await call('GET', '/v1/app/nutrition/diets', token)).json() as {
      choice?: { dietSlug: string | null }; dietSlug?: string | null;
    };
    expect(JSON.stringify(diets)).toContain('low-carb');
    const diary = await (await call('GET', '/v1/app/nutrition/diary', token)).json() as { entries: unknown[] };
    expect(diary.entries).toEqual([]);

    const again = await board(token);
    const open = again.suggestions.find((row) => row.authorKind === 'platform')!;
    expect((await call('POST', `/v1/app/prescriptions/${open.id}/dismiss`, token)).status).toBe(200);
    expect((await board(token)).suggestions.some((row) => row.id === open.id)).toBe(false);

    const exported = await (await call('GET', '/v1/app/prescriptions/export', token)).json() as {
      suggestions: { id: string }[];
    };
    expect(exported.suggestions.length).toBeGreaterThan(0);
    expect((await call('GET', '/v1/app/prescriptions', other)).status).toBe(200);
    const otherBoard = await board(other);
    expect(otherBoard.suggestions.some((row) => row.id === platform!.id)).toBe(false);
    expect((await call('POST', `/v1/app/prescriptions/${platform!.id}/dismiss`, other)).status).toBe(404);
  }, 60_000);

  it('lets a Coach suggest only after consent and keeps the client records', async () => {
    const coach = await member('rx-coach@example.com');
    const client = await member('rx-client@example.com');
    const owner = await member('rx-owner@example.com');
    expect((await call('PUT', '/v1/app/coach', coach, { coach: true })).status).toBe(200);
    expect((await call('POST', '/v1/app/coach/clients', coach, { email: 'rx-client@example.com' })).status)
      .toBe(201);
    const pending = await board(client);
    const link = pending.pendingConsents[0]!;
    expect((await call('POST', `/v1/app/coach/clients/${link.id}/suggestions`, coach, {
      dietSlug: 'low-carb',
    })).status).toBe(404);
    const foodId = randomUUID();
    await database.query(
      'INSERT INTO foods (id, name_pt, category) VALUES (:foodId, \'Arroz do cliente\', \'Grãos\')',
      { replacements: { foodId } },
    );
    await database.query(
      `INSERT INTO diary_entries (id, account_id, local_day, food_id, food_name, grams, nutrients, created_at)
       VALUES (gen_random_uuid(), :id, CURRENT_DATE, :foodId, 'Arroz do cliente', 100, '{}'::jsonb, now())`,
      { replacements: { id: accountId(client), foodId } },
    );
    expect((await call('POST', `/v1/app/coach/clients/${link.id}/consent`, client)).status).toBe(200);
    const [kept] = await database.query(
      'SELECT food_name FROM diary_entries WHERE account_id = :id',
      { replacements: { id: accountId(client) } },
    );
    expect((kept as { food_name: string }[])[0]?.food_name).toBe('Arroz do cliente');
    expect((await call('POST', `/v1/app/coach/clients/${link.id}/suggestions`, coach, {
      dietSlug: 'mediterranea',
    })).status).toBe(201);
    const seen = await board(client);
    const suggestion = seen.suggestions.find((row) => row.authorKind === 'coach');
    expect(suggestion?.authorName.length).toBeGreaterThan(0);
    expect(suggestion?.accepted).toBe(false);
    expect((await call('GET', `/v1/app/coach/clients/${link.id}`, coach)).status).toBe(200);
    expect((await board(coach)).clients.some((row) => row.email === 'rx-client@example.com')).toBe(true);
    await database.query(
      'UPDATE coach_links SET client_account_id = NULL WHERE id = :id',
      { replacements: { id: link.id } },
    );
    expect((await board(coach)).clients.some((row) => row.name === null)).toBe(true);
    await database.query(
      'UPDATE coach_links SET client_account_id = :client WHERE id = :id',
      { replacements: { id: link.id, client: accountId(client) } },
    );
    expect((await call('POST', `/v1/app/coach/clients/${link.id}/withdraw`, client)).status).toBe(200);
    expect((await call('POST', `/v1/app/coach/clients/${link.id}/suggestions`, coach, {
      dietSlug: 'low-carb',
    })).status).toBe(404);
    expect((await board(client)).suggestions.some((row) => row.authorKind === 'coach')).toBe(true);

    expect((await call('POST', '/v1/app/coach/clients', owner, { email: 'rx-client@example.com' })).status)
      .toBe(404);
  }, 60_000);

  it('refuses public professional sign-up and lets an invited professional suggest', async () => {
    expect((await call('POST', '/v1/professional/sign-up', undefined, {
      email: 'rx-pro@example.com', name: 'Clara Lima', council: 'CRN', region: '3', registration: '12345',
    })).status).toBe(403);
    expect((await call('POST', '/v1/admin/professional-invitations', support, {
      email: 'rx-bad@example.com',
      name: 'Clara Lima',
      kind: 'coach',
      country: 'BR',
      authority: 'CRN',
      registration: '12345',
    })).status).toBe(400);
    expect((await call('POST', '/v1/admin/professional-invitations', support, {
      email: 'rx-country@example.com',
      name: 'Clara Lima',
      kind: 'physician',
      authority: 'Ordem',
      registration: '99',
    })).status).toBe(400);

    const invite = async (email: string, kind: string) => {
      expect((await call('POST', '/v1/admin/professional-invitations', support, {
        email, name: 'Clara Lima', kind, country: 'PT', authority: 'Ordem', registration: '99',
      })).status).toBe(202);
      const link = /senha#([\w-]+)/u.exec(sent.at(-1)!.Text)![1]!;
      expect((await call('POST', '/v1/professional/password', undefined, {
        token: link, password: 'outra frase longa e segura',
      })).status).toBe(204);
    };
    await invite('rx-pro@example.com', 'nutritionist');
    const started = await call('POST', '/v1/professional/auth/sign-in', undefined, {
      email: 'rx-pro@example.com', password: 'outra frase longa e segura',
    });
    const step = await started.json() as { ticket: string; secret: string };
    const enrolled = await call('POST', '/v1/professional/auth/enroll', undefined, {
      ticket: step.ticket, code: totp(step.secret, new Date()),
    });
    const professional = (await enrolled.json() as { token: string }).token;
    const listed = await (await call('GET', '/v1/admin/professionals', support)).json() as {
      professionals: {
        email: string; kind: string | null; country: string | null; diary?: unknown;
      }[];
    };
    const row = listed.professionals.find((one) => one.email === 'rx-pro@example.com');
    expect(row?.kind).toBe('nutritionist');
    expect(row?.country).toBe('PT');
    expect(row).not.toHaveProperty('diary');

    const memberToken = await member('rx-grant@example.com');
    const unknown = '/v1/professional/people/00000000-0000-4000-8000-000000000001/suggestions';
    expect((await call('POST', unknown, professional, { doseText: '0.5 mg' })).status).toBe(404);

    const professionals = await (await call('GET', '/v1/admin/professionals', support)).json() as {
      professionals: { id: string; email: string }[];
    };
    const professionalId = professionals.professionals.find((one) => one.email === 'rx-pro@example.com')!.id;
    expect((await call('PUT', `/v1/admin/professionals/${professionalId}/decision`, support, {
      status: 'approved',
      checked: {
        name: 'Clara Lima', council: 'Ordem', region: 'PT', registration: '99',
      },
    })).status).toBe(200);

    const invited = await (await call('POST', '/v1/app/nutrition/professionals', memberToken, {
      sections: ['diary'], periodDays: 90,
    })).json() as { token: string; grant: { id: string } };
    expect((await call('POST', '/v1/professional/invitations', professional, {
      token: invited.token,
    })).status).toBe(204);
    expect((await call('PUT', `/v1/app/nutrition/professionals/${invited.grant.id}/confirmation`, memberToken, {}))
      .ok).toBe(true);

    const before = await (await call('GET', '/v1/app/protocols', memberToken)).json();
    expect((await call('POST', `/v1/professional/people/${invited.grant.id}/suggestions`, professional, {
      doseText: '0.5 mg', dietSlug: 'low-carb',
    })).status).toBe(201);
    const after = await board(memberToken);
    const suggestion = after.suggestions.find((item) => item.authorKind === 'professional');
    expect(suggestion?.authorName).toBe('Clara Lima');
    expect(suggestion?.authorDetail).toContain('nutritionist');
    expect(suggestion?.accepted).toBe(false);
    expect(await (await call('GET', '/v1/app/protocols', memberToken)).json()).toEqual(before);

    expect((await call('DELETE', `/v1/app/nutrition/professionals/${invited.grant.id}`, memberToken)).status)
      .toBe(204);
    expect((await call('POST', `/v1/professional/people/${invited.grant.id}/suggestions`, professional, {
      doseText: '1 mg',
    })).status).toBe(404);
    expect((await board(memberToken)).suggestions.some((item) => item.id === suggestion!.id))
      .toBe(true);

    await (['physician', 'nutrologist', 'personal-trainer'] as const).reduce(async (previous, kind) => {
      await previous;
      const email = `rx-${kind}@example.com`;
      await invite(email, kind);
      const startedKind = await call('POST', '/v1/professional/auth/sign-in', undefined, {
        email, password: 'outra frase longa e segura',
      });
      const stepKind = await startedKind.json() as { ticket: string; secret: string };
      const enrolledKind = await call('POST', '/v1/professional/auth/enroll', undefined, {
        ticket: stepKind.ticket, code: totp(stepKind.secret, new Date()),
      });
      const tokenKind = (await enrolledKind.json() as { token: string }).token;
      const listedKind = await (await call('GET', '/v1/admin/professionals', support)).json() as {
        professionals: { id: string; email: string }[];
      };
      const idKind = listedKind.professionals.find((one) => one.email === email)!.id;
      expect((await call('PUT', `/v1/admin/professionals/${idKind}/decision`, support, {
        status: 'approved',
        checked: {
          name: 'Clara Lima', council: 'Ordem', region: 'PT', registration: '99',
        },
      })).status).toBe(200);
      const grantKind = await (await call('POST', '/v1/app/nutrition/professionals', memberToken, {
        sections: ['diary'], periodDays: 90,
      })).json() as { token: string; grant: { id: string } };
      expect((await call('POST', '/v1/professional/invitations', tokenKind, {
        token: grantKind.token,
      })).status).toBe(204);
      expect((await call(
        'PUT',
        `/v1/app/nutrition/professionals/${grantKind.grant.id}/confirmation`,
        memberToken,
        {},
      )).ok).toBe(true);
      const beforeKind = await (await call('GET', '/v1/app/protocols', memberToken)).json();
      expect((await call(
        'POST',
        `/v1/professional/people/${grantKind.grant.id}/suggestions`,
        tokenKind,
        { doseText: '0.25 mg' },
      )).status).toBe(201);
      expect(await (await call('GET', '/v1/app/protocols', memberToken)).json()).toEqual(beforeKind);
      expect((await call(
        'DELETE',
        `/v1/app/nutrition/professionals/${grantKind.grant.id}`,
        memberToken,
      )).status).toBe(204);
    }, Promise.resolve());

    expect((await call('PUT', `/v1/admin/professionals/${professionalId}/decision`, support, {
      status: 'suspended', reason: 'credential under review now',
    })).status).toBe(200);

    expect((await call('POST', `/v1/app/prescriptions/${suggestion!.id}/accept`, memberToken, {
      parts: ['dose'],
    })).status).toBe(200);
    const [drafts] = await database.query(
      `SELECT p.state, p.dose_mg FROM protocols p
         JOIN accounts a ON a.group_id = p.group_id
        WHERE a.id = :id AND p.state = 'draft'`,
      { replacements: { id: accountId(memberToken) } },
    );
    expect((drafts as { state: string }[]).length).toBe(1);
    const [pending] = await database.query(
      `SELECT count(*)::int AS n FROM scheduled_doses d
         JOIN accounts a ON a.group_id = d.group_id
        WHERE a.id = :id`,
      { replacements: { id: accountId(memberToken) } },
    );
    expect((pending as { n: number }[])[0]?.n).toBe(0);
  }, 60_000);

  it('accepts a dose onto the protocol already stored', async () => {
    const token = await member('rx-dose@example.com');
    const id = accountId(token);
    await database.query(
      `INSERT INTO protocols (id, group_id, kind, member_id, name, dose_mg, frequency, state)
       SELECT gen_random_uuid(), a.group_id, 'ad-hoc', m.id, 'Atual', 0.5, 'daily', 'draft'
         FROM accounts a JOIN members m ON m.account_id = a.id
        WHERE a.id = :id`,
      { replacements: { id } },
    );
    const current = await board(token);
    const platform = current.suggestions.find((row) => row.authorKind === 'platform')!;
    expect(platform.body.doseText).toContain('0.5');
    expect((await call('POST', `/v1/app/prescriptions/${platform.id}/accept`, token, {
      parts: ['dose'],
    })).status).toBe(200);
    const [rows] = await database.query(
      `SELECT p.dose_mg FROM protocols p
         JOIN accounts a ON a.group_id = p.group_id
        WHERE a.id = :id AND p.state = 'draft'`,
      { replacements: { id } },
    );
    expect(Number((rows as { dose_mg: string }[])[0]?.dose_mg)).toBe(0.5);
  }, 60_000);

  it('accepts a training load and leaves the next set empty', async () => {
    const token = await member('rx-train@example.com');
    const id = accountId(token);
    const routineId = randomUUID();
    const dayId = randomUUID();
    const exerciseId = randomUUID();
    await database.query(
      'INSERT INTO routines (id, account_id, title) VALUES (:routineId, :id, \'Peito\')',
      { replacements: { routineId, id } },
    );
    await database.query(
      'INSERT INTO routine_days (id, routine_id, position, label) VALUES (:dayId, :routineId, 1, \'A\')',
      { replacements: { dayId, routineId } },
    );
    await database.query(
      `INSERT INTO routine_exercises (
         id, day_id, position, exercise_name, set_count, rep_low, rep_high, target_load_kg
       ) VALUES (:exerciseId, :dayId, 1, 'Supino', 3, 8, 10, 40)`,
      { replacements: { exerciseId, dayId } },
    );
    const current = await board(token);
    const platform = current.suggestions.find((row) => row.authorKind === 'platform')!;
    if (platform.body.trainingLoadKg === null) {
      await database.query(
        `UPDATE prescription_suggestions SET body = jsonb_set(body, '{trainingLoadKg}', '42')
          WHERE id = :id`,
        { replacements: { id: platform.id } },
      );
    }
    expect((await call('POST', `/v1/app/prescriptions/${platform.id}/accept`, token, {
      parts: ['training'],
    })).status).toBe(200);
    const [loads] = await database.query(
      'SELECT target_load_kg FROM routine_exercises WHERE id = :exerciseId',
      { replacements: { exerciseId } },
    );
    expect(Number((loads as { target_load_kg: string }[])[0]?.target_load_kg)).toBeGreaterThan(0);
    const [sets] = await database.query(
      `SELECT count(*)::int AS n FROM training_sets s
         JOIN training_sessions t ON t.id = s.session_id
        WHERE t.account_id = :id`,
      { replacements: { id } },
    );
    expect((sets as { n: number }[])[0]?.n).toBe(0);
  }, 60_000);

  it('records a professional suggestion in the access history and deletes it with the account', async () => {
    const token = await member('rx-history@example.com');
    expect((await call('POST', '/v1/admin/professional-invitations', support, {
      email: 'rx-history-pro@example.com',
      name: 'Clara Lima',
      kind: 'physician',
      country: 'PT',
      authority: 'Ordem',
      registration: '77',
    })).status).toBe(202);
    const firstLink = /senha#([\w-]+)/u.exec(sent.at(-1)!.Text)![1]!;
    expect((await call('POST', '/v1/admin/professional-invitations/resend', support, {
      email: 'rx-history-pro@example.com',
    })).status).toBe(202);
    const resent = /senha#([\w-]+)/u.exec(sent.at(-1)!.Text)![1]!;
    expect(resent).not.toBe(firstLink);
    expect((await call('POST', '/v1/professional/password', undefined, {
      token: firstLink, password: 'outra frase longa e segura',
    })).status).toBe(400);
    expect((await call('POST', '/v1/professional/password', undefined, {
      token: resent, password: 'outra frase longa e segura',
    })).status).toBe(204);
    const started = await call('POST', '/v1/professional/auth/sign-in', undefined, {
      email: 'rx-history-pro@example.com', password: 'outra frase longa e segura',
    });
    const step = await started.json() as { ticket: string; secret: string };
    const enrolled = await call('POST', '/v1/professional/auth/enroll', undefined, {
      ticket: step.ticket, code: totp(step.secret, new Date()),
    });
    const professional = (await enrolled.json() as { token: string }).token;
    const listed = await (await call('GET', '/v1/admin/professionals', support)).json() as {
      professionals: { id: string; email: string }[];
    };
    const professionalId = listed.professionals.find((one) => one.email === 'rx-history-pro@example.com')!.id;
    expect((await call('PUT', `/v1/admin/professionals/${professionalId}/decision`, support, {
      status: 'approved',
      checked: {
        name: 'Clara Lima', council: 'Ordem', region: 'PT', registration: '77',
      },
    })).status).toBe(200);
    const invited = await (await call('POST', '/v1/app/nutrition/professionals', token, {
      sections: ['diary'], periodDays: 90,
    })).json() as { token: string; grant: { id: string } };
    expect((await call('POST', '/v1/professional/invitations', professional, {
      token: invited.token,
    })).status).toBe(204);
    const grants = await (await call('GET', '/v1/app/nutrition/professionals', token)).json() as {
      grants: {
        professional: {
          kind: string | null; country: string | null; authority: string | null;
        } | null;
      }[];
    };
    expect(grants.grants[0]?.professional).toMatchObject({
      kind: 'physician', country: 'PT', authority: 'Ordem',
    });
    expect((await call(
      'PUT',
      `/v1/app/nutrition/professionals/${invited.grant.id}/confirmation`,
      token,
      {},
    )).ok).toBe(true);
    expect((await call('POST', `/v1/professional/people/${invited.grant.id}/suggestions`, professional, {
      doseText: '0.5 mg',
    })).status).toBe(201);
    const reads = await (await call('GET', '/v1/app/nutrition/professional-reads', token)).json() as {
      reads: { section: string }[];
    };
    expect(reads.reads.some((row) => row.section === 'suggestion')).toBe(true);
    expect((await board(token)).suggestions.some((row) => row.authorKind === 'professional')).toBe(true);
    expect((await call('DELETE', '/v1/app/account', token, { password })).status).toBe(200);
    const [left] = await database.query(
      'SELECT count(*)::int AS n FROM prescription_suggestions WHERE member_account_id = :id',
      { replacements: { id: accountId(token) } },
    );
    expect((left as { n: number }[])[0]?.n).toBe(0);
  }, 60_000);

  it('refuses a missing training load and a dose whose frequency is not daily', async () => {
    const token = await member('rx-missing@example.com');
    const id = accountId(token);
    await database.query(
      `INSERT INTO protocols (id, group_id, kind, member_id, name, dose_mg, frequency, state)
       SELECT gen_random_uuid(), a.group_id, 'ad-hoc', m.id, 'Atual', 0.5, 'daily', 'draft'
         FROM accounts a JOIN members m ON m.account_id = a.id
        WHERE a.id = :id`,
      { replacements: { id } },
    );
    const current = await board(token);
    const platform = current.suggestions.find((row) => row.authorKind === 'platform')!;
    await database.query(
      `UPDATE prescription_suggestions
          SET body = jsonb_set(jsonb_set(body, '{trainingLoadKg}', 'null'), '{frequencyText}', '"weekly"')
        WHERE id = :id`,
      { replacements: { id: platform.id } },
    );
    expect((await call('POST', `/v1/app/prescriptions/${platform.id}/accept`, token, {
      parts: ['training'],
    })).status).toBe(409);
    await database.query(
      `UPDATE prescription_suggestions
          SET body = jsonb_set(jsonb_set(body, '{dietSlug}', 'null'), '{targetCalories}', 'null')
        WHERE id = :id`,
      { replacements: { id: platform.id } },
    );
    const blank = await member('rx-blank@example.com');
    const blankBoard = await board(blank);
    const blankPlatform = blankBoard.suggestions.find((row) => row.authorKind === 'platform')!;
    expect((await call('POST', `/v1/app/prescriptions/${blankPlatform.id}/accept`, blank, {
      parts: ['nutrition'],
    })).status).toBe(409);
    expect((await call('PUT', '/v1/app/coach', token, { coach: true })).status).toBe(200);
    const client = await member('rx-freq@example.com');
    expect((await call('POST', '/v1/app/coach/clients', token, { email: 'rx-freq@example.com' })).status)
      .toBe(201);
    const link = (await board(client)).pendingConsents[0]!;
    expect((await call('POST', `/v1/app/coach/clients/${link.id}/consent`, client)).status).toBe(200);
    expect((await call('POST', `/v1/app/coach/clients/${link.id}/suggestions`, token, {
      doseText: '0.5 mg', frequencyText: 'weekly',
    })).status).toBe(201);
    const coachSuggestion = (await board(client)).suggestions.find((row) => row.authorKind === 'coach')!;
    const clientId = accountId(client);
    await database.query(
      `INSERT INTO protocols (id, group_id, kind, member_id, name, dose_mg, frequency, state)
       SELECT gen_random_uuid(), a.group_id, 'ad-hoc', m.id, 'Atual', 0.25, 'daily', 'draft'
         FROM accounts a JOIN members m ON m.account_id = a.id
        WHERE a.id = :id`,
      { replacements: { id: clientId } },
    );
    const refused = await call('POST', `/v1/app/prescriptions/${coachSuggestion.id}/accept`, client, {
      parts: ['dose'],
    });
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({ code: 'missing_value', fields: ['weekday'] });
    const [rows] = await database.query(
      `SELECT p.frequency FROM protocols p
         JOIN accounts a ON a.group_id = p.group_id
        WHERE a.id = :id AND p.state = 'draft'`,
      { replacements: { id: clientId } },
    );
    expect((rows as { frequency: string }[])[0]?.frequency).toBe('daily');
    expect((await call('POST', `/v1/app/coach/clients/${link.id}/suggestions`, token, {
      doseText: '0.5 mg', frequencyText: 'weekly', weekday: 1,
    })).status).toBe(201);
    const weekly = (await board(client)).suggestions.find((row) => (
      row.authorKind === 'coach' && row.body.weekday === 1
    ))!;
    expect((await call('POST', `/v1/app/prescriptions/${weekly.id}/accept`, client, {
      parts: ['dose'],
    })).status).toBe(200);
    const [written] = await database.query(
      `SELECT p.frequency, p.weekday FROM protocols p
         JOIN accounts a ON a.group_id = p.group_id
        WHERE a.id = :id AND p.state = 'draft'`,
      { replacements: { id: clientId } },
    );
    expect((written as { frequency: string; weekday: number }[])[0]).toMatchObject({
      frequency: 'weekly', weekday: 1,
    });
  }, 60_000);

  it('keeps the other parts open after one part is accepted', async () => {
    const coach = await member('rx-parts-coach@example.com');
    const client = await member('rx-parts@example.com');
    expect((await call('PUT', '/v1/app/coach', coach, { coach: true })).status).toBe(200);
    expect((await call('POST', '/v1/app/coach/clients', coach, {
      email: 'rx-parts@example.com',
    })).status).toBe(201);
    const link = (await board(client)).pendingConsents[0]!;
    expect((await call('POST', `/v1/app/coach/clients/${link.id}/consent`, client)).status).toBe(200);
    expect((await call('POST', `/v1/app/coach/clients/${link.id}/suggestions`, coach, {
      dietSlug: 'low-carb', doseText: '0.5 mg', frequencyText: 'daily',
    })).status).toBe(201);
    const suggestion = (await board(client)).suggestions.find((row) => row.authorKind === 'coach')!;
    expect(suggestion.body.doseText).toBe('0.5 mg');
    expect((await call('POST', `/v1/app/prescriptions/${suggestion.id}/accept`, client, {
      parts: ['nutrition'],
    })).status).toBe(200);
    expect((await call('POST', `/v1/app/prescriptions/${suggestion.id}/accept`, client, {
      parts: ['nutrition'],
    })).status).toBe(200);
    const open = (await board(client)).suggestions.find((row) => row.id === suggestion.id);
    expect(open?.acceptedParts).toEqual(['nutrition']);
    expect((await call('POST', `/v1/app/prescriptions/${suggestion.id}/accept`, client, {
      parts: ['dose'],
    })).status).toBe(200);
    expect((await board(client)).suggestions.some((row) => row.id === suggestion.id)).toBe(false);
    expect((await board(client)).history.some((row) => row.id === suggestion.id && row.accepted))
      .toBe(true);
    expect((await call('POST', `/v1/app/prescriptions/${suggestion.id}/accept`, client, {
      parts: ['nutrition'],
    })).status).toBe(404);
  }, 60_000);

  it('refuses a training accept when the plan line is gone and writes a weekly draft', async () => {
    const coach = await member('rx-week-coach@example.com');
    const client = await member('rx-week@example.com');
    expect((await call('PUT', '/v1/app/coach', coach, { coach: true })).status).toBe(200);
    expect((await call('POST', '/v1/app/coach/clients', coach, { email: 'rx-week@example.com' })).status)
      .toBe(201);
    const link = (await board(client)).pendingConsents[0]!;
    expect((await call('POST', `/v1/app/coach/clients/${link.id}/consent`, client)).status).toBe(200);
    expect((await call('POST', `/v1/app/coach/clients/${link.id}/suggestions`, coach, {
      trainingLoadKg: 42,
    })).status).toBe(201);
    const training = (await board(client)).suggestions.find((row) => (
      row.authorKind === 'coach' && row.body.trainingLoadKg === 42
    ))!;
    expect((await call('POST', `/v1/app/prescriptions/${training.id}/accept`, client, {
      parts: ['training'],
    })).status).toBe(409);
    expect((await call('POST', `/v1/app/coach/clients/${link.id}/suggestions`, coach, {
      doseText: '0.5 mg', frequencyText: 'weekly', weekday: 2,
    })).status).toBe(201);
    const weekly = (await board(client)).suggestions.find((row) => (
      row.authorKind === 'coach' && row.body.weekday === 2
    ))!;
    expect((await call('POST', `/v1/app/prescriptions/${weekly.id}/accept`, client, {
      parts: ['dose'],
    })).status).toBe(200);
    const seen = await board(client);
    const platformAgain = seen.suggestions.find((row) => row.authorKind === 'platform');
    expect(platformAgain?.body.weekday).toBe(2);
  }, 60_000);

  it('refuses a resend without an e-mail and a resend after the password is set', async () => {
    expect((await call('POST', '/v1/admin/professional-invitations/resend', support, {})).status)
      .toBe(400);
    expect((await call('POST', '/v1/admin/professional-invitations/resend', support, {
      email: 'rx-nobody@example.com',
    })).status).toBe(404);
    expect((await call('POST', '/v1/admin/professional-invitations/resend', support, {
      email: 'rx-history-pro@example.com',
    })).status).toBe(404);
  }, 60_000);

  it('revokes an unused professional invitation', async () => {
    expect((await call('POST', '/v1/admin/professional-invitations', support, {
      email: 'rx-revoke@example.com',
      name: 'Clara Lima',
      kind: 'nutritionist',
      country: 'BR',
      authority: 'CRN',
      registration: '12345',
    })).status).toBe(202);
    const link = /senha#([\w-]+)/u.exec(sent.at(-1)!.Text)![1]!;
    expect((await call('POST', '/v1/admin/professional-invitations/revoke', support, {
      email: 'rx-revoke@example.com',
    })).status).toBe(202);
    expect((await call('POST', '/v1/professional/password', undefined, {
      token: link, password: 'outra frase longa e segura',
    })).status).toBe(400);
  }, 60_000);

  it('keeps suggestion text out of the request log', async () => {
    const logFile = `/tmp/x-nurse-prescription-${process.pid}.log`;
    const logged = new Container(
      { ...env, API_LOG_FILE: logFile },
      () => database,
      async (_url, init) => {
        sent.push(JSON.parse(String(init.body)) as { Text: string });
        return new Response('{}', { status: 200 });
      },
    );
    const loggedServer = logged.server().create();
    const loggedBase = await listen(loggedServer);
    try {
      const token = await member('rx-log@example.com');
      expect((await fetch(`${loggedBase}/v1/app/prescriptions`, {
        headers: { authorization: `Bearer ${token}` },
      })).status).toBe(200);
      const { readFileSync } = await import('node:fs');
      const written = readFileSync(logFile, 'utf8');
      expect(written).toContain('GET /v1/app/prescriptions 200');
      expect(written).not.toContain('low-carb');
      expect(written).not.toContain('doseText');
    } finally {
      await new Promise((resolve) => { loggedServer.close(resolve); });
      await logged.close();
    }
  }, 60_000);
});
