import {
  expect, test, type APIRequestContext,
} from '@playwright/test';
import { lastLink } from './support';
import {
  api, bearer, inviteProfessional, logMeal, member, seedFoods, signInMemberUi, supportToken,
} from './nutrition-support';
import { resetAttempts, db, totp } from './training-support';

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
      body: { dietSlug: string | null };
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
