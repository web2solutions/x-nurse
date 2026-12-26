import {
  expect, test, type APIRequestContext, type Page,
} from '@playwright/test';
import { identity, projection } from './lake-projection';
import { lastLink } from './support';
import {
  api, bearer, inviteProfessional, logMeal, member, seedFoods, setProfile, signInMemberUi,
  supportToken,
} from './nutrition-support';
import {
  accountId, resetAttempts, db, shareGroup, totp,
} from './training-support';

// Spec 025: suggestion is not acceptance. Real screens, real API, real Postgres.

const professionalPassword = 'outra frase longa e segura';

test.beforeEach(async () => {
  const client = await db();
  try {
    await resetAttempts(client);
  } finally {
    await client.end();
  }
});

async function board(request: APIRequestContext, token: string) {
  const answer = await request.get(`${api}/v1/app/prescriptions`, { headers: bearer(token) });
  expect(answer.status()).toBe(200);
  return answer.json() as Promise<{
    notice: string;
    suggestions: {
      id: string; authorKind: string; authorName: string; authorDetail: string; accepted: boolean;
      acceptedParts: string[]; version: string;
      body: { dietSlug: string | null; doseText: string | null; substance: string | null };
    }[];
    pendingConsents: { id: string; coachName: string }[];
    clients: { id: string; email: string; state: string }[];
  }>;
}

async function invitedProfessional(
  request: APIRequestContext,
  kind: string,
): Promise<{ email: string; token: string; id: string }> {
  const email = `rx-${kind}-${Date.now()}@example.test`;
  await inviteProfessional(request, email, 'Clara Lima', {
    kind, country: 'PT', authority: 'Ordem', registration: '99',
  });
  const link = await lastLink(request, email, 'profissional/senha');
  expect((await request.post(`${api}/v1/professional/password`, {
    data: { token: link.split('#')[1], password: professionalPassword },
  })).status()).toBe(204);
  const started = await request.post(`${api}/v1/professional/auth/sign-in`, {
    data: { email, password: professionalPassword },
  });
  const step = await started.json() as { ticket: string; secret: string };
  const enrolled = await request.post(`${api}/v1/professional/auth/enroll`, {
    data: { ticket: step.ticket, code: totp(step.secret) },
  });
  expect(enrolled.status(), await enrolled.text()).toBe(200);
  const { token } = await enrolled.json() as { token: string };
  const support = await supportToken(request);
  const listed = await request.get(`${api}/v1/admin/professionals`, { headers: bearer(support) });
  const listedBody = await listed.json() as {
    professionals: { id: string; email: string }[];
  };
  const found = listedBody.professionals.find((one) => one.email === email)!;
  const { id } = found;
  expect((await request.put(`${api}/v1/admin/professionals/${id}/decision`, {
    headers: bearer(support),
    data: {
      status: 'approved',
      checked: {
        name: 'Clara Lima', council: 'Ordem', region: 'PT', registration: '99',
      },
    },
  })).status()).toBe(200);
  return { email, token, id };
}

async function grantAccess(
  request: APIRequestContext,
  memberToken: string,
  professionalToken: string,
): Promise<string> {
  const invited = await (await request.post(`${api}/v1/app/nutrition/professionals`, {
    headers: bearer(memberToken),
    data: { sections: ['diary'], periodDays: 90 },
  })).json() as { token: string; grant: { id: string } };
  expect((await request.post(`${api}/v1/professional/invitations`, {
    headers: bearer(professionalToken),
    data: { token: invited.token },
  })).status()).toBe(204);
  expect((await request.put(
    `${api}/v1/app/nutrition/professionals/${invited.grant.id}/confirmation`,
    { headers: bearer(memberToken), data: {} },
  )).ok()).toBe(true);
  return invited.grant.id;
}

test('025 suggestion stays unaccepted until the member accepts', async ({ page, request }) => {
  test.setTimeout(180_000);
  const owner = await member(request, 'rx');
  expect((await request.put(`${api}/v1/app/nutrition/settings`, {
    headers: bearer(owner.token), data: { goal: 'lose-fat' },
  })).status()).toBe(200);
  const before = await (await request.get(`${api}/v1/app/nutrition/diets`, {
    headers: bearer(owner.token),
  })).json() as { choice: { dietSlug: string | null } };

  await signInMemberUi(page, owner.email);
  await page.goto('/hoje');
  await expect(page.getByTestId('prescription-today')).toContainText('Ainda não foi aceita');
  // 030/T-003 AC-004.1: changing appearance must leave the suggestion pending.
  await page.getByRole('button', { name: 'Appearance', exact: true }).click();
  await page.getByRole('combobox', { name: 'Palette', exact: true }).selectOption('violet');
  await page.getByRole('combobox', { name: 'Appearance mode', exact: true }).selectOption('light');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('prescription-today')).toContainText('Ainda não foi aceita');
  const afterOpen = await (await request.get(`${api}/v1/app/nutrition/diets`, {
    headers: bearer(owner.token),
  })).json() as { choice: { dietSlug: string | null } };
  expect(afterOpen.choice.dietSlug).toBe(before.choice.dietSlug);

  await page.getByRole('button', { name: 'Aceitar nutrição' }).first().click();
  await expect.poll(async () => {
    const diets = await (await request.get(`${api}/v1/app/nutrition/diets`, {
      headers: bearer(owner.token),
    })).json() as { choice: { dietSlug: string | null } };
    return diets.choice.dietSlug;
  }).toBe('low-carb');
});

test('025 Coach suggests only after consent and the client keeps records', async ({ request }) => {
  test.setTimeout(120_000);
  const coach = await member(request, 'rx-coach');
  const client = await member(request, 'rx-client');
  const other = await member(request, 'rx-other');
  const [foodId] = await seedFoods([{ namePt: 'Arroz do cliente', nutrients: { calories: 130 } }]);
  const entry = await logMeal(request, client.token, foodId!, 100, 'g');
  expect((await request.put(`${api}/v1/app/coach`, {
    headers: bearer(coach.token), data: { coach: true },
  })).status()).toBe(200);
  expect((await request.post(`${api}/v1/app/coach/clients`, {
    headers: bearer(coach.token), data: { email: client.email },
  })).status()).toBe(201);
  const pending = await board(request, client.token);
  const link = pending.pendingConsents[0]!;
  expect((await request.post(`${api}/v1/app/coach/clients/${link.id}/suggestions`, {
    headers: bearer(coach.token), data: { dietSlug: 'low-carb' },
  })).status()).toBe(404);
  expect((await request.post(`${api}/v1/app/coach/clients/${link.id}/consent`, {
    headers: bearer(client.token),
  })).status()).toBe(200);
  // 034/AC-012.1. A Coach link does not grant lake consent.
  await setProfile(request, client.token, { heightCm: 171 });
  expect(await projection(await identity(client.email))).toHaveLength(0);
  const diary = await (await request.get(`${api}/v1/app/nutrition/diary`, {
    headers: bearer(client.token),
  })).json() as { entries: { id: string }[] };
  expect(diary.entries.some((row) => row.id === entry)).toBe(true);
  expect((await request.post(`${api}/v1/app/coach/clients/${link.id}/suggestions`, {
    headers: bearer(coach.token), data: { dietSlug: 'mediterranea' },
  })).status()).toBe(201);
  const seen = await board(request, client.token);
  const suggestion = seen.suggestions.find((row) => row.authorKind === 'coach');
  expect(suggestion?.authorName.length).toBeGreaterThan(0);
  expect(suggestion?.accepted).toBe(false);
  const otherBoard = await board(request, other.token);
  expect(otherBoard.suggestions.some((row) => row.id === suggestion!.id)).toBe(false);
  expect((await request.post(`${api}/v1/app/prescriptions/${suggestion!.id}/dismiss`, {
    headers: bearer(other.token),
  })).status()).toBe(404);
});

test('025 operator invites a professional and public sign-up is refused', async ({ request }) => {
  test.setTimeout(120_000);
  expect((await request.post(`${api}/v1/professional/sign-up`, {
    data: {
      email: `rx-public-${Date.now()}@example.test`,
      name: 'Clara Lima',
      council: 'CRN',
      region: '3',
      registration: '12345',
    },
  })).status()).toBe(403);
  const token = await supportToken(request);
  const refused = await request.post(`${api}/v1/admin/professional-invitations`, {
    headers: bearer(token),
    data: {
      email: `rx-kind-${Date.now()}@example.test`,
      name: 'Clara Lima',
      kind: 'coach',
      country: 'BR',
      authority: 'CRN',
      registration: '12345',
    },
  });
  expect(refused.status()).toBe(400);
  expect((await request.post(`${api}/v1/admin/professional-invitations`, {
    headers: bearer(token),
    data: {
      email: `rx-country-${Date.now()}@example.test`,
      name: 'Clara Lima',
      kind: 'physician',
      authority: 'Ordem',
      registration: '99',
    },
  })).status()).toBe(400);
  const email = `rx-pro-${Date.now()}@example.test`;
  await inviteProfessional(request, email, 'Clara Lima', {
    kind: 'physician', country: 'PT', authority: 'Ordem', registration: '99',
  });
  const link = await lastLink(request, email, 'profissional/senha');
  expect((await request.post(`${api}/v1/professional/password`, {
    data: { token: link.split('#')[1], password: professionalPassword },
  })).status()).toBe(204);
  const listed = await request.get(`${api}/v1/admin/professionals`, { headers: bearer(token) });
  expect(listed.status()).toBe(200);
  const body = await listed.json() as { professionals: Record<string, unknown>[] };
  const row = body.professionals.find((one) => one.email === email);
  expect(row?.kind).toBe('physician');
  expect(row?.country).toBe('PT');
  expect(row).not.toHaveProperty('diary');
  expect(row).not.toHaveProperty('dose');
});

test('025 each professional kind suggests and does not accept', async ({ request }) => {
  test.setTimeout(240_000);
  const owner = await member(request, 'rx-kinds');
  const kinds = ['physician', 'nutrologist', 'nutritionist', 'personal-trainer'] as const;
  await kinds.reduce(async (previous, kind) => {
    await previous;
    const professional = await invitedProfessional(request, kind);
    expect((await request.post(
      `${api}/v1/professional/people/00000000-0000-4000-8000-000000000001/suggestions`,
      { headers: bearer(professional.token), data: { doseText: '0.5 mg' } },
    )).status()).toBe(404);
    const grantId = await grantAccess(request, owner.token, professional.token);
    const before = await (await request.get(`${api}/v1/app/protocols`, {
      headers: bearer(owner.token),
    })).json();
    expect((await request.post(`${api}/v1/professional/people/${grantId}/suggestions`, {
      headers: bearer(professional.token),
      data: { doseText: '0.5 mg', dietSlug: 'low-carb' },
    })).status()).toBe(201);
    const seen = await board(request, owner.token);
    const suggestion = seen.suggestions.find((row) => (
      row.authorKind === 'professional' && row.authorDetail.includes(kind)
    ));
    expect(suggestion?.authorName).toBe('Clara Lima');
    expect(suggestion?.accepted).toBe(false);
    expect(await (await request.get(`${api}/v1/app/protocols`, {
      headers: bearer(owner.token),
    })).json()).toEqual(before);
    expect((await request.delete(`${api}/v1/app/nutrition/professionals/${grantId}`, {
      headers: bearer(owner.token),
    })).status()).toBe(204);
    expect((await request.post(`${api}/v1/professional/people/${grantId}/suggestions`, {
      headers: bearer(professional.token), data: { doseText: '1 mg' },
    })).status()).toBe(404);
    expect((await board(request, owner.token)).suggestions.some((row) => row.id === suggestion!.id))
      .toBe(true);
    if (kind === 'physician') {
      const support = await supportToken(request);
      expect((await request.put(`${api}/v1/admin/professionals/${professional.id}/decision`, {
        headers: bearer(support),
        data: { status: 'suspended', reason: 'credential under review now' },
      })).status()).toBe(200);
    }
  }, Promise.resolve());
});

/** The professional's first sign-in on the screen; answers the session token. */
async function enroll(page: Page, email: string): Promise<string> {
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(professionalPassword);
  await page.getByRole('button', { name: 'Continue' }).click();
  const secret = (await page.getByTestId('totp-secret').textContent())!.trim();
  await page.getByLabel('6-digit code').fill(totp(secret));
  const answer = page.waitForResponse((one) => one.url().endsWith('/v1/professional/auth/enroll'));
  await page.getByRole('button', { name: 'Verify' }).click();
  return (await (await answer).json() as { token: string }).token;
}

type Protocol = { id: string; name: string; dose_mg: number; state: string };

/** The member's own protocols, oldest first, read as the database owner. */
async function protocolsOf(email: string): Promise<Protocol[]> {
  const client = await db();
  try {
    const { rows } = await client.query<Protocol>(
      `SELECT p.id, p.name, p.dose_mg::float AS dose_mg, p.state
         FROM protocols p JOIN members m ON m.id = p.member_id
        WHERE m.account_id = $1 ORDER BY p.created_at, p.id`,
      [await accountId(client, email)],
    );
    return rows;
  } finally {
    await client.end();
  }
}

async function seedProtocol(email: string, name: string, doseMg: number, at: string) {
  const client = await db();
  try {
    await client.query(
      `INSERT INTO protocols (id, group_id, kind, member_id, name, dose_mg, frequency, state, created_at)
       SELECT gen_random_uuid(), m.group_id, 'ad-hoc', m.id, $2, $3, 'daily', 'active', $4
         FROM members m WHERE m.account_id = $1`,
      [await accountId(client, email), name, doseMg, at],
    );
  } finally {
    await client.end();
  }
}

async function coachOf(request: APIRequestContext, clientEmail: string, clientToken: string) {
  const coach = await member(request, 'rx-dose-coach');
  expect((await request.put(`${api}/v1/app/coach`, {
    headers: bearer(coach.token), data: { coach: true },
  })).status()).toBe(200);
  expect((await request.post(`${api}/v1/app/coach/clients`, {
    headers: bearer(coach.token), data: { email: clientEmail },
  })).status()).toBe(201);
  const link = (await board(request, clientToken)).pendingConsents[0]!;
  expect((await request.post(`${api}/v1/app/coach/clients/${link.id}/consent`, {
    headers: bearer(clientToken),
  })).status()).toBe(200);
  return async (data: Record<string, unknown>) => {
    expect((await request.post(`${api}/v1/app/coach/clients/${link.id}/suggestions`, {
      headers: bearer(coach.token), data,
    })).status()).toBe(201);
  };
}

test('025/AC-006.2 AC-006.3 AC-023.1 AC-025.1 a dose reaches only the accepting member and that substance', async ({
  page, request,
}) => {
  test.setTimeout(180_000);
  const ana = await member(request, 'rx-house-ana');
  const bia = await member(request, 'rx-house-bia');
  const client = await db();
  try {
    await shareGroup(client, ana.email, bia.email);
  } finally {
    await client.end();
  }
  await seedProtocol(ana.email, 'Creatina', 1, '2026-01-01');
  await seedProtocol(ana.email, 'Cafeína', 2, '2026-02-01');
  await seedProtocol(bia.email, 'Creatina', 3, '2026-03-01');
  const suggest = await coachOf(request, ana.email, ana.token);
  await suggest({ substance: 'creatina', doseText: '5 mg' });
  await suggest({ doseText: '9 mg' });

  await signInMemberUi(page, ana.email);
  await page.goto('/hoje');
  const card = (text: string) => page.getByTestId('prescription-suggestion').filter({ hasText: text });
  await expect(card('Dose de Cafeína: 2 mg')).toBeVisible();

  await card('Dose: 9 mg').getByRole('button', { name: 'Aceitar dose' }).click();
  await expect(card('Dose: 9 mg').getByRole('alert')).toHaveText('Não foi aceita: falta substância.');

  await card('Dose de creatina: 5 mg').getByRole('button', { name: 'Aceitar dose' }).click();
  await expect(card('Dose de creatina: 5 mg')).toHaveCount(0);
  expect((await protocolsOf(ana.email)).map((row) => [row.name, row.dose_mg]))
    .toEqual([['Creatina', 5], ['Cafeína', 2]]);
  expect((await protocolsOf(bia.email)).map((row) => [row.name, row.dose_mg]))
    .toEqual([['Creatina', 3]]);
});

test('025/AC-006.4 two open protocols of the substance refuse the dose and neither changes', async ({
  page, request,
}) => {
  test.setTimeout(120_000);
  const owner = await member(request, 'rx-two');
  await seedProtocol(owner.email, 'Creatina', 1, '2026-01-01');
  await seedProtocol(owner.email, 'creatina', 2, '2026-02-01');
  const suggest = await coachOf(request, owner.email, owner.token);
  await suggest({ substance: 'Creatina', doseText: '5 mg' });

  await signInMemberUi(page, owner.email);
  await page.goto('/hoje');
  const card = page.getByTestId('prescription-suggestion').filter({ hasText: 'Dose de Creatina: 5 mg' });
  await card.getByRole('button', { name: 'Aceitar dose' }).click();
  await expect(card.getByRole('alert')).toHaveText(
    'Não foi aceita: você tem mais de um protocolo aberto desta substância.',
  );
  expect((await protocolsOf(owner.email)).map((row) => [row.name, row.dose_mg]))
    .toEqual([['Creatina', 1], ['creatina', 2]]);
});

test('025/AC-024.1 AC-024.2 NFR-004 acceptance is one unit and the stored body is sealed', async ({ request }) => {
  test.setTimeout(120_000);
  const owner = await member(request, 'rx-unit');
  const suggest = await coachOf(request, owner.email, owner.token);
  await suggest({ dietSlug: 'mediterranea', trainingLoadKg: 42 });
  await suggest({ substance: 'Creatina', doseText: '5 mg' });
  const open = (await board(request, owner.token)).suggestions;
  const accept = ({ id, version }: typeof open[number], parts: string[]) => request.post(
    `${api}/v1/app/prescriptions/${id}/accept`,
    { headers: bearer(owner.token), data: { parts, version } },
  );

  const mixed = open.find((row) => row.body.dietSlug === 'mediterranea')!;
  const refused = await accept(mixed, ['nutrition', 'training']);
  expect(refused.status()).toBe(409);
  expect(await refused.json()).toMatchObject({ code: 'missing_value', fields: ['training'] });
  const diets = await (await request.get(`${api}/v1/app/nutrition/diets`, {
    headers: bearer(owner.token),
  })).json() as { choice: { dietSlug: string | null } };
  expect(diets.choice.dietSlug).toBeNull();

  const dose = open.find((row) => row.body.substance === 'Creatina')!;
  const answers = await Promise.all(Array.from({ length: 5 }, () => accept(dose, ['dose'])));
  expect(answers.map((answer) => answer.status()).sort()).toEqual([200, 404, 404, 404, 404]);
  expect(await protocolsOf(owner.email)).toMatchObject([
    { name: 'Creatina', dose_mg: 5, state: 'draft' },
  ]);

  const client = await db();
  try {
    const { rows } = await client.query<{ body: unknown; body_sealed: string }>(
      'SELECT body, body_sealed FROM prescription_suggestions WHERE member_account_id = $1',
      [await accountId(client, owner.email)],
    );
    expect(rows.length).toBeGreaterThan(1);
    rows.forEach((row) => {
      expect(row.body).toBeNull();
      expect(row.body_sealed).toMatch(/^v1\./u);
    });
  } finally {
    await client.end();
  }
});

test('025/AC-024.3 different suggestions of one substance accepted together leave one draft', async ({ request }) => {
  test.setTimeout(120_000);
  const owner = await member(request, 'rx-race');
  const suggest = await coachOf(request, owner.email, owner.token);
  const substances = Array.from({ length: 8 }, (_, index) => `Substância ${index}`);
  await substances.reduce(async (previous, substance) => {
    await previous;
    await suggest({ substance, doseText: '5 mg' });
    await suggest({ substance, doseText: '7 mg' });
  }, Promise.resolve());
  const open = (await board(request, owner.token)).suggestions;

  await substances.reduce(async (previous, substance) => {
    await previous;
    const pair = open.filter((row) => row.body.substance === substance);
    expect(pair).toHaveLength(2);
    const answers = await Promise.all(pair.map((row) => request.post(
      `${api}/v1/app/prescriptions/${row.id}/accept`,
      { headers: bearer(owner.token), data: { parts: ['dose'], version: row.version } },
    )));
    expect(answers.map((answer) => answer.status())).toEqual([200, 200]);
  }, Promise.resolve());
  expect((await protocolsOf(owner.email)).map((row) => row.name).sort()).toEqual(substances);
});

test('025/AC-024.4 parts accepted in opposite orders at the same time do not block each other', async ({ request }) => {
  test.setTimeout(120_000);
  const owner = await member(request, 'rx-order');
  const suggest = await coachOf(request, owner.email, owner.token);
  const rounds = Array.from({ length: 10 }, (_, index) => `Ordem ${index}`);
  await rounds.reduce(async (previous, substance) => {
    await previous;
    await suggest({ substance, doseText: '5 mg', dietSlug: 'mediterranea' });
    await suggest({ substance, doseText: '7 mg', dietSlug: 'mediterranea' });
  }, Promise.resolve());
  const open = (await board(request, owner.token)).suggestions;

  await rounds.reduce(async (previous, substance) => {
    await previous;
    const pair = open.filter((row) => row.body.substance === substance);
    expect(pair).toHaveLength(2);
    const orders = [['nutrition', 'dose'], ['dose', 'nutrition']];
    const answers = await Promise.all(pair.map((row, index) => request.post(
      `${api}/v1/app/prescriptions/${row.id}/accept`,
      { headers: bearer(owner.token), data: { parts: orders[index], version: row.version } },
    )));
    expect(answers.map((answer) => answer.status())).toEqual([200, 200]);
  }, Promise.resolve());
  expect((await protocolsOf(owner.email)).map((row) => row.name).sort()).toEqual(rounds);
});

test('025/AC-024.5 a suggestion that changed after the screen loaded is shown again, not applied', async ({
  page, request,
}) => {
  test.setTimeout(120_000);
  const owner = await member(request, 'rx-changed');
  const goal = async (value: string) => {
    expect((await request.put(`${api}/v1/app/nutrition/settings`, {
      headers: bearer(owner.token), data: { goal: value },
    })).status()).toBe(200);
  };
  const choice = async () => (await (await request.get(`${api}/v1/app/nutrition/diets`, {
    headers: bearer(owner.token),
  })).json() as { choice: { dietSlug: string | null } }).choice.dietSlug;
  await goal('lose-fat');
  await signInMemberUi(page, owner.email);
  await page.goto('/hoje');
  const card = page.getByTestId('prescription-suggestion').filter({ hasText: 'X-Coach' });
  await expect(card).toContainText('Dieta: low-carb');

  // Another device changes the goal and reads the board, which rewrites the open suggestion.
  await goal('gain-muscle');
  await board(request, owner.token);
  await card.getByRole('button', { name: 'Aceitar nutrição' }).click();
  await expect(card.getByRole('alert')).toHaveText(
    'Não foi aceita: a sugestão mudou. Confira os valores e aceite de novo.',
  );
  await expect(card).toContainText('Dieta: iifym');
  expect(await choice()).toBeNull();

  await card.getByRole('button', { name: 'Aceitar nutrição' }).click();
  await expect.poll(choice).toBe('iifym');
});

test('025/AC-023.2 a professional names the substance on the screen and the member accepts it', async ({
  browser, page, request,
}) => {
  test.setTimeout(180_000);
  const owner = await member(request, 'rx-named');
  const email = `rx-screen-${Date.now()}@example.test`;
  await inviteProfessional(request, email, 'Clara Lima', {
    kind: 'physician', country: 'PT', authority: 'Ordem', registration: '99',
  });
  const link = await lastLink(request, email, 'profissional/senha');
  expect((await request.post(`${api}/v1/professional/password`, {
    data: { token: link.split('#')[1], password: professionalPassword },
  })).status()).toBe(204);
  const client = await db();
  try {
    await client.query(
      'UPDATE professional_accounts SET status = \'approved\' WHERE email = $1',
      [email],
    );
  } finally {
    await client.end();
  }

  const desk = await (await browser.newContext()).newPage();
  try {
    await desk.goto('/profissional/entrar');
    const token = await enroll(desk, email);
    const grantId = await grantAccess(request, owner.token, token);
    await desk.getByRole('button', { name: 'Refresh list' }).click();
    await desk.getByTestId(`person-${grantId}`).click();
    const form = desk.getByTestId('professional-suggest');
    await form.getByLabel('Suggested dose').fill('5 mg');
    await form.getByRole('button', { name: 'Send suggestion' }).click();
    await expect(form).toContainText('Name the substance and the dose.');
    await form.getByLabel('Substance').fill('Creatina');
    await form.getByRole('button', { name: 'Send suggestion' }).click();
    await expect(form).toContainText('Suggestion sent. It has not been accepted.');
  } finally {
    await desk.context().close();
  }

  await signInMemberUi(page, owner.email);
  await page.goto('/hoje');
  const card = page.getByTestId('prescription-suggestion').filter({ hasText: 'Clara Lima' });
  await expect(card).toContainText('Dose de Creatina: 5 mg');
  await card.getByRole('button', { name: 'Aceitar dose' }).click();
  await expect(card).toHaveCount(0);
  expect(await protocolsOf(owner.email)).toMatchObject([
    { name: 'Creatina', dose_mg: 5, state: 'draft' },
  ]);
});
