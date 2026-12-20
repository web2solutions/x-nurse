import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { publishProduct, signUpCustomer } from './support';
import choose from './choice';

// 001/FR-052, FR-053, FR-054: the Agenda week lists each dose, opens it with the day actions,
// and moves between weeks. Real screen, real API, real Postgres.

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

test('the Agenda week shows the doses and opens one for the day actions', async ({ page, request }) => {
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
  await page.getByRole('button', { name: 'Semana' }).click();
  const week = page.getByTestId('agenda-week');
  await expect(week.getByText('· Hoje')).toBeVisible();
  await expect(week.getByRole('button', { name: /08:00/u })).toBeVisible();
  await expect(week.getByRole('button', { name: /20:00/u })).toBeVisible();
  await expect(week.getByRole('button', { name: /08:00/u })).toContainText(product.name);
  await expect(week.getByRole('button', { name: /08:00/u })).toContainText('0,5 mg');
  await expect(week.getByText('Pendente').first()).toBeVisible();

  // NFR-002: the state is text, each day has a heading, and a dose opens from the keyboard.
  await expect(week.getByRole('heading', { name: /Segunda/u })).toBeVisible();
  await week.getByRole('button', { name: /08:00/u }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  const audit = await new AxeBuilder({ page })
    .include('[data-testid="agenda-week"]')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  expect(audit.violations.map((violation) => violation.id)).toEqual([]);

  // AC-053.1: a tap opens the dose and confirming it marks the chip taken.
  await week.getByRole('button', { name: /08:00/u }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Confirmar' }).click();
  await expect(week.getByText('Feita')).toBeVisible();

  // AC-054.3: the next week still shows the active daily doses, and going back returns.
  await page.getByRole('button', { name: 'Próxima semana' }).click();
  await expect(week.getByRole('button', { name: /08:00/u }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Semana anterior' }).click();
  await expect(week.getByText('· Hoje')).toBeVisible();

  // AC-054.1: pausing drops the pending doses from today on.
  await page.getByRole('button', { name: 'Lista' }).click();
  await protocol.getByRole('button', { name: 'Pausar' }).click();
  await expect(protocol.getByText('Pausado')).toBeVisible();
  await page.getByRole('button', { name: 'Semana' }).click();
  await expect(page.getByTestId('agenda-week').getByRole('button', { name: /20:00/u })).toHaveCount(0);
  await expect(page.getByTestId('agenda-week').getByText('Feita')).toBeVisible();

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

  await page.getByRole('button', { name: 'Semana' }).click();
  const week = page.getByTestId('agenda-week');
  await week.getByRole('button', { name: /08:00/u }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Confirmar' }).click();
  await expect(week.getByText('Feita')).toBeVisible();

  // AC-053.2: a failed dose action shows the error inside the dose, and the retry succeeds.
  await page.route('**/v1/app/doses/*/reject', (route) => route.abort());
  await week.getByRole('button', { name: /20:00/u }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Rejeitar' }).click();
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('Não foi possível concluir.');
  await page.unroute('**/v1/app/doses/*/reject');
  await page.getByRole('dialog').getByRole('button', { name: 'Rejeitar' }).click();
  await expect(week.getByText('Rejeitada')).toBeVisible();

  // AC-052.2: taken and skipped chips stay, and a completed protocol adds no later dose.
  await expect(week.getByText('Feita')).toBeVisible();
  await expect(week.getByText('Rejeitada')).toBeVisible();
  await page.getByRole('button', { name: 'Lista' }).click();
  await protocol.getByRole('button', { name: 'Concluir' }).click();
  await page.getByRole('dialog', { name: `Concluir ${product.name}?` })
    .getByRole('button', { name: 'Concluir' }).click();
  await page.getByRole('button', { name: 'Semana' }).click();
  await expect(week.getByText('Feita')).toBeVisible();
  await expect(week.getByText('Rejeitada')).toBeVisible();
  await page.getByRole('button', { name: 'Próxima semana' }).click();
  await expect(week.getByRole('button', { name: new RegExp(product.name, 'u') })).toHaveCount(0);
  await page.getByRole('button', { name: 'Semana anterior' }).click();

  // AC-052.3: the week names the group's time zone and marks that zone's today.
  await page.getByRole('link', { name: 'Configurações' }).first().click();
  await choose(page.getByLabel('Fuso horário'), 'Pacific/Kiritimati');
  await page.getByRole('button', { name: 'Salvar configurações' }).click();
  await expect(page.getByRole('status')).toHaveText('Configurações salvas.');
  await page.getByRole('link', { name: 'Agenda' }).first().click();
  await page.getByRole('button', { name: 'Semana' }).click();
  await expect(page.getByText('Fuso Pacific/Kiritimati')).toBeVisible();
  const groupToday = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Pacific/Kiritimati', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
  const marked = groupToday.split('-').reverse().join('/');
  await expect(week.getByRole('heading', { name: /Hoje/u })).toBeVisible();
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
  await page.getByRole('button', { name: 'Semana' }).click();
  await expect(page.getByTestId('agenda-week').getByRole('button', { name: new RegExp(needed.name, 'u') }))
    .toHaveCount(0);
  await page.getByRole('button', { name: 'Próxima semana' }).click();
  await expect(page.getByTestId('agenda-week').getByRole('button', { name: new RegExp(needed.name, 'u') }))
    .toHaveCount(0);
});
