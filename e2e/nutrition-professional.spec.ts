import AxeBuilder from '@axe-core/playwright';
import {
  expect, test, type APIRequestContext, type Browser, type Page,
} from '@playwright/test';
import confirmOfficeWrite from './office-write';
import {
  accountId, api, backoffice, bearer, createOperator, db, inviteProfessional, logInto, member,
  memberToken, newEmail, readDay, readyProfessional, resetAttempts, seedFoods, setProfile,
  shareGroup, signInMemberUi, signInProfessionalUi, signUpMember, type Member,
} from './nutrition-support';
import { memberPassword, operatorPassword, totp } from './training-support';

// Spec 021, delivery 3: the professional account and the access a member gives it. Real screens,
// real API, real Postgres, and the real mail for the password link.

const password = memberPassword;

test.beforeEach(async () => {
  const client = await db();
  try {
    await resetAttempts(client);
  } finally {
    await client.end();
  }
});

async function sql(text: string, values: unknown[]): Promise<void> {
  const client = await db();
  try {
    await client.query(text, values);
  } finally {
    await client.end();
  }
}

/** Customer sign-in of an invited professional, then English for the chart copy (027, 032). */
async function enterProfessional(page: Page, email: string): Promise<void> {
  await signInProfessionalUi(page, email);
  await page.getByTestId('language-selector').getByRole('button', { name: 'EN' }).click();
}

/** An approved professional on its own screen. The check by the desk has its own test below. */
async function approved(browser: Browser, request: APIRequestContext, name: string) {
  const page = await (await browser.newContext()).newPage();
  const email = newEmail('pro');
  const token = await readyProfessional(request, email, name);
  await enterProfessional(page, email);
  await page.goto('/pacientes');
  await expect(page.getByTestId('professional-status')).toHaveText('Approved');
  return { page, email, token };
}

const grantsPath = `${api}/v1/app/nutrition/professionals`;

async function invite(
  request: APIRequestContext,
  token: string,
  sections: string[],
  extra: Record<string, unknown> = {},
) {
  return request.post(grantsPath, {
    headers: bearer(token), data: { sections, periodDays: 90, ...extra },
  });
}

/** Invites, accepts, and confirms through the API; answers the id of the grant. */
async function grant(
  request: APIRequestContext,
  owner: Member,
  professional: string,
  sections: string[],
): Promise<string> {
  const made = await (await invite(request, owner.token, sections)).json() as {
    token: string; grant: { id: string };
  };
  expect((await request.post(`${api}/v1/professional/invitations`, {
    headers: bearer(professional), data: { token: made.token },
  })).status()).toBe(204);
  expect((await request.put(`${grantsPath}/${made.grant.id}/confirmation`, {
    headers: bearer(owner.token), data: {},
  })).ok()).toBe(true);
  return made.grant.id;
}

const readSection = async (
  request: APIRequestContext,
  token: string,
  id: string,
  section: string,
) => (await request.get(`${api}/v1/professional/people/${id}/${section}`, {
  headers: bearer(token),
})).status();

test('021 a member opens the diary to a checked professional and ends it', async ({ browser, page, request }) => {
  test.setTimeout(240_000);
  const name = `Clara Lima ${Date.now()}`;
  const owner = await member(request, 'pro-member');
  const [rice] = await seedFoods([{
    namePt: 'Arroz do acompanhamento',
    category: 'Grãos',
    nutrients: {
      calories: 130, protein: 2.5, carbohydrate: 28, fat: 0.3,
    },
  }]);
  const { today } = await readDay(request, owner.token);
  expect(await logInto(request, owner.token, today, 'lunch', [{ foodId: rice!, grams: 200 }])).toBe(201);

  // AC-022: only the diary starts selected, and 90 days is the default.
  await signInMemberUi(page, owner.email);
  await page.goto('/nutricao');
  await page.getByTestId('nutrition-nav-acessos').click();
  await page.getByRole('tab', { name: 'Convite' }).click();
  await expect(page.getByTestId('invite-section-diary')).toBeChecked();
  await Promise.all(['body', 'plan', 'record', 'assessment'].map((section) => (
    expect(page.getByTestId(`invite-section-${section}`)).not.toBeChecked()
  )));
  await expect(page.getByTestId('invite-period-90')).toBeChecked();
  await page.getByTestId('grant-create').click();
  const link = await page.getByLabel('Link do convite').inputValue();
  expect(link).toContain('/profissional/convite#');
  await page.getByRole('tab', { name: 'Acessos' }).click();
  const memberCard = page.getByTestId(/^grant-[0-9a-f]{8}-/u);
  await expect(memberCard.getByTestId('grant-state')).toHaveText('Convite aberto');

  // 032/FR-001: the invited professional signs in as a customer, then accepts.
  const pro = await (await browser.newContext()).newPage();
  const email = newEmail('pro');
  await inviteProfessional(request, email, name);
  await signUpMember(request, email);
  await pro.goto(link);
  await expect(pro).toHaveURL(/\/entrar/u);
  await pro.getByLabel('E-mail').fill(email);
  await pro.getByLabel('Senha', { exact: true }).fill(password);
  await pro.getByRole('button', { name: 'Entrar' }).click();
  await expect(pro.getByRole('button', { name: 'Aceitar convite' })).toBeVisible({ timeout: 20_000 });
  await pro.getByTestId('language-selector').getByRole('button', { name: 'EN' }).click();
  const token = await memberToken(request, email);

  // AC-021.1: refused while the registration waits.
  await pro.getByRole('button', { name: 'Accept invitation' }).click();
  await expect(pro.getByRole('alert')).toContainText('not approved yet');
  const office = await (await browser.newContext()).newPage();
  await office.goto(`${backoffice}/entrar`);
  await office.getByLabel('E-mail').fill(createOperator('support'));
  await office.getByLabel('Senha').fill(operatorPassword);
  await office.getByRole('button', { name: 'Continuar' }).click();
  const secret = (await office.getByTestId('totp-secret').textContent())!.trim();
  await office.getByLabel('Código').fill(totp(secret));
  await office.getByRole('button', { name: 'Verificar' }).click();
  await office.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Profissionais' }).click();
  const row = office.getByTestId(/^professional-row-/u).filter({ hasText: name });
  await row.click();
  const detail = office.getByTestId('professional-detail');
  await expect(detail).toContainText('12345');
  await expect(detail.getByRole('button', { name: 'Recusar' })).toBeDisabled();
  await detail.getByRole('button', { name: 'Aprovar' }).click();
  await confirmOfficeWrite(office);
  await expect(detail.getByTestId('professional-state')).toHaveText('Aprovado');

  await pro.getByRole('button', { name: 'Try to accept again' }).click();
  await expect(pro.getByText('Invitation accepted')).toBeVisible();
  // AC-022.1: the same link does not work twice.
  expect((await request.post(`${api}/v1/professional/invitations`, {
    headers: bearer(token), data: { token: link.split('#')[1] },
  })).status()).toBe(400);

  // AC-023.1: nothing before the confirmation.
  await pro.getByRole('link', { name: 'Go to the patient list' }).click();
  await expect(pro.getByText('Nobody has confirmed your access yet.')).toBeVisible();
  await page.reload();
  await expect(memberCard.getByTestId('grant-state')).toHaveText('Esperando a sua confirmação');
  await expect(memberCard).toContainText(name);
  await expect(memberCard.getByTestId('grant-registration'))
    .toHaveText('nutritionist · CRN · BR · registro 12345');
  await memberCard.getByRole('button', { name: 'Confirmar acesso' }).click();
  await expect(memberCard.getByTestId('grant-state')).toHaveText('Ativo');

  // The professional reads the granted section on the screen, and sees no other.
  await pro.getByRole('button', { name: 'Refresh list' }).click();
  await pro.getByTestId(/^person-/u).click();
  await expect(pro.getByTestId('confidential')).toContainText('Confidential records');
  await expect(pro.getByTestId(`granted-${today}`)).toContainText('Arroz do acompanhamento');
  await expect(pro.getByTestId(`granted-${today}`)).toContainText('260 kcal');
  await expect(pro.getByRole('tab')).toHaveCount(1);
  const id = pro.url().split('/').at(-1)!;

  // AC-024.1 and AC-024.2: what was not granted answers as not found; a granted diary write stores.
  expect(await readSection(request, token, id, 'diary')).toBe(200);
  expect(await Promise.all(['assessment', 'plan', 'body', 'record', 'lab-results'].map((section) => (
    readSection(request, token, id, section)
  )))).toEqual([404, 404, 404, 404, 404]);
  expect(await readSection(request, token, '00000000-0000-4000-8000-000000000001', 'diary')).toBe(404);
  const before = (await readDay(request, owner.token)).entries;
  // 027: the professional holds a customer session, so another person's diary entry is not found.
  expect((await request.delete(`${api}/v1/app/nutrition/diary/${before[0]!.id}`, {
    headers: bearer(token),
  })).status()).toBe(404);
  expect((await request.put(`${api}/v1/professional/people/${id}/assessment`, {
    headers: bearer(token),
    data: {
      history: 'None', allergies: '', restrictions: '', routine: '', reason: 'Should refuse',
    },
  })).status()).toBe(404);
  expect((await request.put(`${api}/v1/professional/people/${id}/diary`, {
    headers: bearer(token),
    data: {
      localDay: today,
      mealSlot: 'dinner',
      eatenAt: null,
      items: [{
        foodId: rice, ownFoodId: null, quantity: 80, unit: 'g',
      }],
    },
  })).status()).toBe(201);
  expect((await readDay(request, owner.token)).entries.some((entry) => (
    entry.foodName?.includes('Arroz do acompanhamento') && entry.grams === 80
  ))).toBe(true);

  // AC-026.1: the member sees who read what.
  await page.reload();
  await page.getByRole('tab', { name: 'Leituras' }).click();
  await expect(page.getByTestId('grant-history')).toContainText(`${name} · Diário e meta`);

  // AC-025.1: ending the access stops the next read.
  await page.getByRole('tab', { name: 'Acessos' }).click();
  await memberCard.getByRole('button', { name: 'Encerrar acesso' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Encerrar acesso' }).click();
  await expect(page.getByTestId('grant-notice')).toHaveText('Acesso encerrado.');
  await expect(memberCard).toHaveCount(0);
  await pro.getByRole('button', { name: 'Previous week' }).click();
  await expect(pro.getByTestId('access-gone')).toBeVisible();
  expect(await readSection(request, token, id, 'diary')).toBe(404);
  await page.getByRole('tab', { name: 'Leituras' }).click();
  await expect(page.getByTestId('grant-history')).toContainText(name);
});

test('021 a professional reads every granted part and only of its own people', async ({ browser, page, request }) => {
  test.setTimeout(240_000);
  const tag = Date.now();
  const [ana, bruno, carla] = [
    await member(request, 'pro-ana'), await member(request, 'pro-bruno'), await member(request, 'pro-carla'),
  ];
  const names = async (one: Member, value: string) => sql(
    'UPDATE members SET name = $1 WHERE account_id = (SELECT id FROM accounts WHERE email = $2)',
    [value, one.email],
  );
  await names(ana, `Ana ${tag}`);
  await names(bruno, `Bruno ${tag}`);
  await names(carla, `Carla ${tag}`);
  const [beans] = await seedFoods([{
    namePt: 'Feijão do acompanhamento',
    category: 'Leguminosas',
    nutrients: {
      calories: 76, protein: 4.8, carbohydrate: 13.6, fat: 0.5,
    },
  }]);
  await setProfile(request, ana.token, {
    biologicalSex: 'female', birthDay: '1990-05-10', heightCm: 165, activity: 'moderate',
  });
  const { today } = await readDay(request, ana.token);
  await logInto(request, ana.token, today, 'lunch', [{ foodId: beans!, grams: 100 }]);
  const put = async (path: string, data: unknown) => {
    const res = await request.put(`${api}${path}`, { headers: bearer(ana.token), data });
    expect(res.ok(), await res.text()).toBe(true);
  };
  await put('/v1/app/nutrition/check-ins', {
    localDay: today, hunger: 4, energy: 2, digestion: 3, sleepHours: 7.5, note: 'Dormi tarde',
  });
  // 029/FR-030: what is at home is not in any granted part.
  const homeName = `Pimenta secreta ${tag}`;
  const [pepper] = await seedFoods([{ namePt: homeName, nutrients: { calories: 40 } }]);
  await put('/v1/app/nutrition/home-foods', { foods: [{ foodId: pepper!, ownFoodId: null }] });
  await put('/v1/app/nutrition/assessment', {
    reason: 'Correr 10 km', history: '', allergies: 'Amendoim', restrictions: '', routine: '',
  });
  expect((await request.post(`${api}/v1/app/training/weight`, {
    headers: bearer(ana.token), data: { weightKg: 61.4 },
  })).status()).toBe(201);

  const pro = await approved(browser, request, `Davi Rocha ${tag}`);
  const all = ['diary', 'body', 'plan', 'record', 'assessment'];
  const anaGrant = await grant(request, ana, pro.token, all);
  const brunoGrant = await grant(request, bruno, pro.token, ['diary']);

  // AC-028.1: the two people of its grants, and no way to take the content out.
  // 031/T-004 AC-002.1: professional actions must remain reachable beside the signature.
  const original = pro.page.viewportSize()!;
  await pro.page.setViewportSize({ width: 320, height: 800 });
  const leave = pro.page.getByRole('button', { name: 'Sign out' });
  const brand = pro.page.getByRole('link', { name: 'Professional area home' });
  const checkHeader = async (size: string) => {
    await pro.page.evaluate((value) => { document.documentElement.style.fontSize = value; }, size);
    await expect(leave).toBeInViewport({ ratio: 1 });
    await expect(brand).toBeInViewport({ ratio: 1 });
    expect(await brand.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
  };
  await checkHeader('100%');
  await checkHeader('200%');
  await pro.page.evaluate(() => { document.documentElement.style.fontSize = ''; });
  await pro.page.setViewportSize(original);
  await pro.page.getByRole('button', { name: 'Sign out' }).click();
  await expect(pro.page).toHaveURL(/\/entrar$/u);
  await enterProfessional(pro.page, pro.email);
  await pro.page.goto('/pacientes');
  const list = pro.page.getByRole('list', { name: 'People' }).getByRole('listitem');
  await expect(list).toHaveCount(2);
  await expect(list.nth(0)).toContainText(`Ana ${tag}`);
  await expect(list.nth(1)).toContainText(`Bruno ${tag}`);
  await expect(pro.page.getByText(`Carla ${tag}`)).toHaveCount(0);
  await pro.page.getByTestId(`person-${anaGrant}`).click();
  await expect(pro.page.getByTestId('confidential')).toContainText(`Confidential records: Ana ${tag}`);
  await expect(pro.page.getByTestId(`granted-${today}`)).toContainText('Feijão do acompanhamento');
  await expect(pro.page.getByTestId(`granted-${today}`)).toContainText('76 kcal');
  await expect(pro.page.getByRole('button', { name: /export|download|print/iu })).toHaveCount(0);
  await expect(pro.page.getByRole('link', { name: /export|download|print/iu })).toHaveCount(0);
  await pro.page.getByRole('button', { name: 'Previous week' }).click();
  await expect(pro.page.getByText('No food logged this week.')).toBeVisible();

  const scan = async (target: Page) => {
    await target.evaluate(async () => {
      await Promise.all(document.getAnimations().map((animation) => (
        animation.finished.catch(() => undefined)
      )));
    });
    const { violations } = await new AxeBuilder({ page: target })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    expect(violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html}`)).toEqual([]);
    expect(await target.evaluate(() => (
      document.documentElement.scrollWidth - document.documentElement.clientWidth
    ))).toBeLessThanOrEqual(0);
  };
  await pro.page.setViewportSize({ width: 375, height: 812 });
  const part = async (name: string, text: string) => {
    await pro.page.getByRole('tab', { name }).click();
    await expect(pro.page.getByText(text).first()).toBeVisible();
    await scan(pro.page);
  };
  await part('Weight and measurements', '61.4 kg');
  await part('Plan', 'No meal planned this week.');
  await part('Daily check-in', 'Dormi tarde');
  await part('Assessment', 'Amendoim');
  // 029/FR-030: no granted part names what is at home, and a professional reads only an own list.
  const parts = await Promise.all(all.map(async (section) => {
    const answer = await request.get(`${api}/v1/professional/people/${anaGrant}/${section}`, {
      headers: bearer(pro.token),
    });
    expect(answer.status()).toBe(200);
    return answer.text();
  }));
  expect(parts.join('')).not.toContain(homeName);
  expect(parts.join('')).not.toContain(pepper!);
  // A professional signs in with an own customer account (032), so this read answers its own list.
  const ownFoods = await request.get(`${api}/v1/app/nutrition/home-foods`, { headers: bearer(pro.token) });
  expect(ownFoods.status()).toBe(200);
  const ownFoodsText = await ownFoods.text();
  expect(ownFoodsText).not.toContain(homeName);
  expect(ownFoodsText).not.toContain(pepper!);
  // Decision 0027: the page is in English, and so are its shared controls.
  await expect(pro.page.locator('html')).toHaveAttribute('lang', 'en');

  // AC-025.1 on the screen: the part that is open stays, and the next read says the access ended.
  expect((await request.put(`${grantsPath}/${anaGrant}/sections`, {
    headers: bearer(ana.token), data: { sections: ['diary'] },
  })).ok()).toBe(true);
  await pro.page.getByRole('tab', { name: 'Weight and measurements' }).click();
  await expect(pro.page.getByTestId('access-gone')).toBeVisible();

  // AC-025.2: the end of the period stops the read, and the member renews it.
  expect(await readSection(request, pro.token, brunoGrant, 'diary')).toBe(200);
  await sql("UPDATE nutrition_grants SET expires_at = now() - interval '1 minute' WHERE id = $1", [brunoGrant]);
  expect(await readSection(request, pro.token, brunoGrant, 'diary')).toBe(404);
  await page.setViewportSize({ width: 375, height: 812 });
  await signInMemberUi(page, bruno.email);
  await page.goto('/nutricao/acessos');
  const card = page.getByTestId(`grant-${brunoGrant}`);
  await expect(card.getByTestId('grant-state')).toHaveText('Expirado');
  await scan(page);
  await card.getByTestId(`renew-${brunoGrant}-30`).check({ force: true });
  await card.getByRole('button', { name: 'Renovar' }).click();
  await expect(card.getByTestId('grant-state')).toHaveText('Ativo');
  expect(await readSection(request, pro.token, brunoGrant, 'diary')).toBe(200);

  // Removing the last part ends the access.
  await card.getByRole('button', { name: 'Mudar partes' }).click();
  await card.getByTestId(`grant-section-${brunoGrant}-diary`).uncheck();
  await card.getByRole('button', { name: 'Salvar partes' }).click();
  await expect(card).toHaveCount(0);
  expect(await readSection(request, pro.token, brunoGrant, 'diary')).toBe(404);
});

test('021 refusals: old invitations, a suspended account, and a group owner', async ({ browser, page, request }) => {
  test.setTimeout(240_000);
  const name = `Elisa Prado ${Date.now()}`;
  const [owner, partner] = [await member(request, 'pro-owner'), await member(request, 'pro-partner')];
  const pro = await approved(browser, request, name);
  const accept = async (token: string) => (await request.post(`${api}/v1/professional/invitations`, {
    headers: bearer(pro.token), data: { token },
  })).status();
  const made = async () => (await (await invite(request, partner.token, ['diary'])).json() as {
    token: string; grant: { id: string };
  });

  // AC-022.1: replaced, and older than 7 days.
  const first = await made();
  const second = await made();
  expect(await accept(first.token)).toBe(400);
  await sql("UPDATE nutrition_grants SET invite_expires_at = now() - interval '1 minute' WHERE id = $1", [second.grant.id]);
  expect(await accept(second.token)).toBe(400);

  // AC-027.1: the owner of the group, with the share flag on, cannot grant for another member.
  const client = await db();
  let partnerId = '';
  try {
    await shareGroup(client, owner.email, partner.email);
    partnerId = await accountId(client, partner.email);
  } finally {
    await client.end();
  }
  expect((await request.put(`${api}/v1/app/training/share`, {
    headers: bearer(partner.token), data: { shareWithOwner: true },
  })).ok()).toBe(true);
  await Promise.all([{ memberId: partnerId }, { accountId: partnerId }].map(async (extra) => {
    expect((await invite(request, owner.token, ['diary'], extra)).status()).toBe(400);
  }));
  const id = await grant(request, partner, pro.token, ['diary']);
  expect((await request.delete(`${grantsPath}/${id}`, { headers: bearer(owner.token), data: {} })).status()).toBe(404);

  // AC-021.2: suspending on the backoffice stops the next read.
  expect(await readSection(request, pro.token, id, 'diary')).toBe(200);
  await page.goto(`${backoffice}/entrar`);
  await page.getByLabel('E-mail').fill(createOperator('support'));
  await page.getByLabel('Senha').fill(operatorPassword);
  await page.getByRole('button', { name: 'Continuar' }).click();
  const secret = (await page.getByTestId('totp-secret').textContent())!.trim();
  await page.getByLabel('Código').fill(totp(secret));
  await page.getByRole('button', { name: 'Verificar' }).click();
  await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Profissionais' }).click();
  await page.getByLabel('Situação').selectOption('approved');
  await page.getByTestId(/^professional-row-/u).filter({ hasText: name }).click();
  const detail = page.getByTestId('professional-detail');
  await detail.getByLabel('Motivo').fill('Registro cassado pelo conselho.');
  await detail.getByRole('button', { name: 'Suspender' }).click();
  await confirmOfficeWrite(page, true);
  await expect(detail.getByTestId('professional-state')).toHaveText('Suspenso');
  expect(await readSection(request, pro.token, id, 'diary')).toBe(403);
});

test('029/AC-070.1 closing Corpo shows it closed and the next professional read is refused', async ({ browser, page, request }) => {
  test.setTimeout(240_000);
  const name = `Lia Costa ${Date.now()}`;
  const owner = await member(request, 'grant-preview');
  const pro = await approved(browser, request, name);
  const grantId = await grant(request, owner, pro.token, ['diary', 'body']);
  expect(await readSection(request, pro.token, grantId, 'body')).toBe(200);
  await signInMemberUi(page, owner.email);
  await page.goto('/nutricao/acessos');
  await expect(page.getByTestId('grant-preview')).toContainText('Peso e medidas');
  const card = page.getByTestId(`grant-${grantId}`);
  await card.getByRole('button', { name: 'Mudar partes' }).click();
  await card.getByTestId(`grant-section-${grantId}-body`).uncheck();
  await expect(page.getByTestId('grant-preview')).toContainText('Fechado: Peso e medidas');
  await card.getByRole('button', { name: 'Salvar partes' }).click();
  await expect(page.getByTestId('grant-preview')).toContainText('Fechado: Peso e medidas');
  expect(await readSection(request, pro.token, grantId, 'body')).toBe(404);
  expect(await readSection(request, pro.token, grantId, 'diary')).toBe(200);
});
