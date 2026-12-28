import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { api, publishProduct, signUpCustomer } from './support';
import choose from './choice';

// 001/FR-052, FR-053, FR-054: the Agenda week lists each dose, opens it with the day actions,
// and moves between weeks. Real screen, real API, real Postgres.

const todayColumn = (page: Page) => page.getByTestId('agenda-week').locator('section').filter({
  has: page.getByRole('heading', { name: /Today|Hoje/u }),
});

const saveProtocol = async (page: Page, productName: string, time: string, dose?: string) => {
  const protocol = page.getByTestId('protocol-row').filter({ hasText: productName });
  await protocol.getByRole('button', { name: 'Editar' }).click();
  if (dose !== undefined) {
    await page.getByRole('dialog').getByLabel('Dose (mg)').fill(dose);
  }
  await page.getByRole('dialog').getByLabel('Horário', { exact: true }).fill(time);
  await page.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(page.getByRole('status')).toHaveText('Protocolo atualizado.');
};

const addLiquid = async (page: Page, productName: string) => {
  await page.getByRole('button', { name: 'Adicionar item' }).click();
  await choose(page.getByLabel('Produto'), { label: productName });
  await choose(page.getByLabel('Forma'), 'liquid');
  await page.getByLabel('Concentração (mg/ml)').fill('2,5');
  await page.getByLabel('Volume (ml)').fill('4');
  await page.getByLabel('Lote').fill('L-1');
  await choose(page.getByLabel('Protocolo'), 'ad-hoc');
  await page.getByRole('button', { name: 'Salvar item' }).click();
};

test('the Agenda week shows the doses and opens one for the day actions', async ({
  page, request,
}) => {
  test.setTimeout(180_000);
  const product = await publishProduct(request, {
    sealedShelfDays: null, reconstitutedShelfDays: null,
  });
  await signUpCustomer(page, request);

  await page.getByRole('link', { name: 'Estoque' }).first().click();
  await addLiquid(page, product.name);
  await expect(page.getByRole('status')).toHaveText('Item adicionado ao estoque.');
  const item = page.getByTestId('inventory-row').filter({ hasText: product.name });
  await item.getByRole('button', { name: 'Abrir' }).click();
  await expect(item.getByText('Em uso')).toBeVisible();

  await page.getByRole('link', { name: 'Agenda' }).first().click();
  const protocol = page.getByTestId('protocol-row').filter({ hasText: product.name });
  await protocol.getByRole('button', { name: 'Editar' }).click();
  await page.getByRole('dialog').getByLabel('Dose (mg)').fill('0,5');
  await page.getByRole('dialog').getByLabel('Horário', { exact: true }).fill('08:00');
  await page.getByRole('dialog').getByLabel('Segundo horário').fill('20:00');
  await page.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(page.getByRole('status')).toHaveText('Protocolo atualizado.');

  // AC-052.1: the week shows both doses of today, with time, dose, and state.
  await page.getByRole('button', { name: /^(Week|Semana)$/u }).click();
  const week = page.getByTestId('agenda-week');
  await expect(week.getByText(/· (Today|Hoje)/u)).toBeVisible();
  const today = todayColumn(page);
  await expect(today.getByRole('button', { name: /08:00/u })).toBeVisible();
  await expect(today.getByRole('button', { name: /20:00/u })).toBeVisible();
  await expect(today.getByRole('button', { name: /08:00/u })).toContainText(product.name);
  await expect(today.getByRole('button', { name: /08:00/u })).toContainText(/0[.,]5 mg/u);
  await expect(today.getByText(/^(Pending|Pendente)$/u).first()).toBeVisible();

  // NFR-002: the state is text, each day has a heading, and a dose opens from the keyboard.
  await expect(week.getByRole('heading', { name: /Monday|Segunda/u })).toBeVisible();
  await today.getByRole('button', { name: /08:00/u }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  const audit = await new AxeBuilder({ page })
    .include('[data-testid="agenda-week"]')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  expect(audit.violations.map((violation) => violation.id)).toEqual([]);

  // AC-053.1: a tap opens the dose and confirming it marks the chip taken.
  await todayColumn(page).getByRole('button', { name: /08:00/u }).click();
  await page.getByRole('dialog').getByRole('button', { name: /^(Confirm|Confirmar)$/u }).click();
  await expect(todayColumn(page).getByText(/^(Taken|Feita)$/u)).toBeVisible();

  // AC-054.3: the next week still shows the active daily doses, and going back returns.
  await page.getByRole('button', { name: /^(Next week|Próxima semana)$/u }).click();
  await expect(week.getByRole('button', { name: /08:00/u }).first()).toBeVisible();
  await page.getByRole('button', { name: /^(Previous week|Semana anterior)$/u }).click();
  await expect(week.getByText(/· (Today|Hoje)/u)).toBeVisible();

  // AC-054.1: pausing drops the pending doses from today on.
  await page.getByRole('button', { name: /^(List|Lista)$/u }).click();
  await protocol.getByRole('button', { name: 'Pausar' }).click();
  await expect(protocol.getByText('Pausado')).toBeVisible();
  await page.getByRole('button', { name: /^(Week|Semana)$/u }).click();
  await expect(todayColumn(page).getByRole('button', { name: /20:00/u })).toHaveCount(0);
  await expect(todayColumn(page).getByText(/^(Taken|Feita)$/u)).toBeVisible();

  // NFR-001: at 375 px the week scrolls inside its container.
  await page.setViewportSize({ width: 375, height: 800 });
  const overflow = await page.getByTestId('agenda-week').evaluate((node) => (
    node.scrollWidth > node.clientWidth
    && document.documentElement.scrollWidth <= window.innerWidth + 1
  ));
  expect(overflow).toBe(true);
});

test('taken and skipped chips, a failed dose action, the group zone, and as-needed', async ({
  page, request,
}) => {
  test.setTimeout(180_000);
  const product = await publishProduct(request, {
    sealedShelfDays: null, reconstitutedShelfDays: null,
  });
  await signUpCustomer(page, request);
  await page.getByRole('link', { name: 'Estoque' }).first().click();
  await addLiquid(page, product.name);
  const item = page.getByTestId('inventory-row').filter({ hasText: product.name });
  await item.getByRole('button', { name: 'Abrir' }).click();
  await page.getByRole('link', { name: 'Agenda' }).first().click();
  const protocol = page.getByTestId('protocol-row').filter({ hasText: product.name });
  await protocol.getByRole('button', { name: 'Editar' }).click();
  await page.getByRole('dialog').getByLabel('Dose (mg)').fill('0,5');
  await page.getByRole('dialog').getByLabel('Horário', { exact: true }).fill('08:00');
  await page.getByRole('dialog').getByLabel('Segundo horário').fill('20:00');
  await page.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(page.getByRole('status')).toHaveText('Protocolo atualizado.');

  await page.getByRole('button', { name: /^(Week|Semana)$/u }).click();
  const week = page.getByTestId('agenda-week');
  await todayColumn(page).getByRole('button', { name: /08:00/u }).click();
  await page.getByRole('dialog').getByRole('button', { name: /^(Confirm|Confirmar)$/u }).click();
  await expect(todayColumn(page).getByText(/^(Taken|Feita)$/u)).toBeVisible();

  // AC-053.2: a failed dose action shows the error inside the dose, and the retry succeeds.
  await page.route('**/v1/app/doses/*/reject', (route) => route.abort());
  await todayColumn(page).getByRole('button', { name: /20:00/u }).click();
  await page.getByRole('dialog').getByRole('button', { name: /^(Reject|Rejeitar)$/u }).click();
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText(/Could not finish\.|Não foi possível concluir/u);
  await page.unroute('**/v1/app/doses/*/reject');
  await page.getByRole('dialog').getByRole('button', { name: /^(Reject|Rejeitar)$/u }).click();
  await expect(week.getByText(/^(Rejected|Rejeitada)$/u)).toBeVisible();

  // AC-052.2: taken and skipped chips stay, and a completed protocol adds no later dose.
  await expect(week.getByText(/^(Taken|Feita)$/u)).toBeVisible();
  await expect(week.getByText(/^(Rejected|Rejeitada)$/u)).toBeVisible();
  await page.getByRole('button', { name: /^(List|Lista)$/u }).click();
  await protocol.getByRole('button', { name: 'Concluir' }).click();
  await page.getByRole('dialog', { name: `Concluir ${product.name}?` })
    .getByRole('button', { name: 'Concluir' }).click();
  await page.getByRole('button', { name: /^(Week|Semana)$/u }).click();
  await expect(week.getByText(/^(Taken|Feita)$/u)).toBeVisible();
  await expect(week.getByText(/^(Rejected|Rejeitada)$/u)).toBeVisible();
  await page.getByRole('button', { name: /^(Next week|Próxima semana)$/u }).click();
  await expect(week.getByRole('button', { name: new RegExp(product.name, 'u') })).toHaveCount(0);
  await page.getByRole('button', { name: /^(Previous week|Semana anterior)$/u }).click();

  // AC-052.3: the week names the group's time zone and marks that zone's today.
  await page.getByRole('link', { name: 'Configurações' }).first().click();
  await choose(page.getByLabel('Fuso horário'), 'Pacific/Kiritimati');
  await page.getByRole('button', { name: 'Salvar configurações' }).click();
  await expect(page.getByRole('status')).toHaveText('Configurações salvas.');
  await page.getByRole('link', { name: 'Agenda' }).first().click();
  await page.getByRole('button', { name: /^(Week|Semana)$/u }).click();
  await expect(page.getByText(/Time zone Pacific\/Kiritimati|Fuso horário Pacific\/Kiritimati/u)).toBeVisible();
  const groupToday = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Pacific/Kiritimati', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
  const marked = groupToday.split('-').reverse().join('/');
  await expect(week.getByRole('heading', { name: /Today|Hoje/u })).toBeVisible();
  await expect(week.getByText(marked)).toBeVisible();

  // AC-054.2: an as-needed protocol adds no scheduled dose.
  const needed = await publishProduct(request, {
    sealedShelfDays: null, reconstitutedShelfDays: null,
  });
  await page.getByRole('link', { name: 'Estoque' }).first().click();
  await addLiquid(page, needed.name);
  const neededItem = page.getByTestId('inventory-row').filter({ hasText: needed.name });
  await neededItem.getByRole('button', { name: 'Abrir' }).click();
  await page.getByRole('link', { name: 'Agenda' }).first().click();
  const neededProtocol = page.getByTestId('protocol-row').filter({ hasText: needed.name });
  await neededProtocol.getByRole('button', { name: 'Editar' }).click();
  await page.getByRole('dialog').getByLabel('Dose (mg)').fill('0,5');
  await page.getByRole('dialog').getByLabel('Horário', { exact: true }).fill('08:00');
  await choose(page.getByRole('dialog').getByLabel('Frequência'), 'as_needed');
  await page.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(page.getByRole('status')).toHaveText('Protocolo atualizado.');
  await page.getByRole('button', { name: /^(Week|Semana)$/u }).click();
  const neededDose = new RegExp(needed.name, 'u');
  await expect(page.getByTestId('agenda-week').getByRole('button', { name: neededDose }))
    .toHaveCount(0);
  await page.getByRole('button', { name: /^(Next week|Próxima semana)$/u }).click();
  await expect(page.getByTestId('agenda-week').getByRole('button', { name: neededDose }))
    .toHaveCount(0);
});

test('a failed week load retries, and a linked member does not see another window', async ({
  page, browser, request,
}) => {
  test.setTimeout(240_000);
  const shelf = { sealedShelfDays: null, reconstitutedShelfDays: null };
  const own = await publishProduct(request, shelf);
  const theirs = await publishProduct(request, shelf);
  const email = await signUpCustomer(page, request);

  await page.getByRole('link', { name: 'Estoque' }).first().click();
  await addLiquid(page, own.name);
  const ownItem = page.getByTestId('inventory-row').filter({ hasText: own.name });
  await ownItem.getByRole('button', { name: 'Abrir' }).click();
  await page.getByRole('link', { name: 'Estoque' }).first().click();
  await addLiquid(page, theirs.name);
  const theirsItem = page.getByTestId('inventory-row').filter({ hasText: theirs.name });
  await theirsItem.getByRole('button', { name: 'Abrir' }).click();

  await page.getByRole('link', { name: 'Grupo e membros' }).first().click();
  await page.getByLabel('Nome', { exact: true }).fill('Theo');
  await choose(page.getByLabel('Papel'), 'dependent');
  await page.getByRole('button', { name: 'Adicionar membro' }).click();
  await expect(page.getByRole('status')).toHaveText('Membro adicionado.');

  await page.getByRole('link', { name: 'Agenda' }).first().click();
  await saveProtocol(page, own.name, '08:00', '0,5');
  await saveProtocol(page, theirs.name, '08:00', '0,5');
  await choose(page.getByLabel(`Membro de ${theirs.name}`), { label: 'Theo' });
  await expect(page.getByRole('status')).toHaveText('Membro do protocolo atualizado.');

  await page.getByRole('link', { name: 'Grupo e membros' }).first().click();
  await page.getByTestId('member-row').filter({ hasText: 'Theo' })
    .getByRole('button', { name: 'Convidar Theo' }).click();
  const link = await page.getByLabel('Link do convite').inputValue();

  const context = await browser.newContext();
  const member = await context.newPage();
  const memberEmail = await signUpCustomer(member, request);
  await member.goto(new URL(link).pathname);
  await member.getByRole('button', { name: 'Aceitar convite' }).click();
  await expect(member).toHaveURL(/\/hoje$/u);

  const signed = await request.post(`${api}/v1/app/auth/sign-in`, {
    data: { email, password: 'uma frase longa e segura' },
  });
  const { accessToken } = await signed.json() as { accessToken: string };
  expect((await request.put(`${api}/v1/app/windows`, {
    headers: { authorization: `Bearer ${accessToken}` },
    data: { windows: [{ name: 'Owner private window', startsAt: '06:00', endsAt: '22:00' }] },
  })).status()).toBe(200);
  const memberSigned = await request.post(`${api}/v1/app/auth/sign-in`, {
    data: { email: memberEmail, password: 'uma frase longa e segura' },
  });
  const memberToken = (await memberSigned.json() as { accessToken: string }).accessToken;
  expect((await request.put(`${api}/v1/app/windows`, {
    headers: { authorization: `Bearer ${memberToken}` },
    data: {
      windows: [{
        name: 'Private other-member window', startsAt: '06:00', endsAt: '22:00',
      }],
    },
  })).status()).toBe(200);

  // Stored doses keep the window they were planned with, so a time change replans them.
  await page.getByRole('link', { name: 'Agenda' }).first().click();
  await saveProtocol(page, own.name, '09:00');
  await saveProtocol(page, theirs.name, '09:00');

  await page.getByRole('button', { name: /^(Week|Semana)$/u }).click();
  await expect(page.getByTestId('agenda-week')).toBeVisible();
  const shownMonday = await page.getByTestId('agenda-week')
    .locator('section')
    .first()
    .locator('p')
    .first()
    .innerText();

  // XNU-275: a failed Next or Previous read retries that exact destination.
  const isoMonday = (shown: string) => shown.split('/').reverse().join('-');
  const shownDate = (monday: string) => monday.split('-').reverse().join('/');
  const shiftMonday = (monday: string, days: number) => {
    const date = new Date(`${monday}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
  };
  const refuseWeek = (url: URL) => url.pathname === '/v1/app/schedule/week';
  let anchor = isoMonday(shownMonday);
  const destinations = [[/^(Next week|Próxima semana)$/u, 7], [/^(Previous week|Semana anterior)$/u, -7]] as const;
  await destinations.reduce(async (previous, [button, days]) => {
    await previous;
    const intended = shiftMonday(anchor, days);
    await page.route(refuseWeek, (route) => route.fulfill({
      status: 500, contentType: 'application/json', body: '{"code":"internal","fields":[]}',
    }));
    await page.getByRole('button', { name: button }).click();
    await expect(page.getByRole('alert').filter({ hasText: /Could not finish\.|Não foi possível concluir/u })).toBeVisible();
    await expect(page.getByTestId('agenda-week').locator('section').first().locator('p')
      .first()).toHaveText(shownDate(anchor));
    await page.unroute(refuseWeek);
    const retried = page.waitForResponse((response) => (
      response.url().includes('/v1/app/schedule/week') && response.ok()
    ));
    await page.getByRole('button', { name: /^(Try again|Tentar de novo)$/u }).click();
    expect(await (await retried).json()).toMatchObject({ monday: intended });
    await expect(page.getByTestId('agenda-week').locator('section').first().locator('p')
      .first()).toHaveText(shownDate(intended));
    anchor = intended;
  }, Promise.resolve());

  const weekResponse = member.waitForResponse((response) => (
    response.url().includes('/v1/app/schedule/week') && response.ok()
  ));
  await member.getByRole('link', { name: 'Agenda' }).first().click();
  await member.getByRole('button', { name: /^(Week|Semana)$/u }).click();
  const payload = await (await weekResponse).json() as { windows: { name: string }[] };
  expect(payload.windows.map((window) => window.name)).toContain('Private other-member window');
  expect(payload.windows.map((window) => window.name)).not.toContain('Owner private window');
  await expect(member.getByTestId('agenda-week')).toContainText(theirs.name);
  await expect(member.getByTestId('agenda-week')).not.toContainText(own.name);
  await expect(member.getByTestId('agenda-week')).toContainText('Private other-member window');
  await expect(member.getByTestId('agenda-week')).not.toContainText('Owner private window');
  await context.close();
});
