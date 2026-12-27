import { expect, test, type Page } from '@playwright/test';
import {
  db, logMeal, logWeight, member, seedFood, setProfile, signInMemberUi,
} from './nutrition-support';
import { publishProduct } from './support';
import choose from './choice';

// 011 (FR-001 a FR-006): the customer-area audit fixes on the real screens, the real API
// and real Postgres. AC-001.1 diary nutrients, AC-002.1 pt-BR numbers, AC-003.1 mobile
// bottom navigation, AC-004.1 no horizontal scroll, AC-005.1 Portuguese placeholders,
// AC-006.1 no phantom line under the product name.

/** Elements wider than the viewport, for the failure message (same probe as XNU-107). */
async function expectNoHorizontalScroll(page: Page) {
  const result = await page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const wide = [...document.querySelectorAll('body *')]
      .filter((node) => node.getBoundingClientRect().right > width + 0.5)
      .slice(0, 5)
      .map((node) => `${node.tagName.toLowerCase()}.${(node.getAttribute('class') ?? '').slice(0, 50)}`);
    return { scroll: document.documentElement.scrollWidth, width, wide };
  });
  expect(result.scroll, JSON.stringify(result.wide)).toBeLessThanOrEqual(result.width);
}

test('AC-001.1: the diary shows only non-zero secondary nutrients, in Portuguese, behind a disclosure', async ({ page, request }) => {
  test.setTimeout(180_000);
  const account = await member(request, 'audit-diary');
  const client = await db();
  let foodId = '';
  try {
    foodId = await seedFood(client, {
      namePt: 'Alimento Auditoria',
      nameEn: 'Audit Food',
      nutrients: {
        calories: 120,
        protein: 10,
        carbohydrate: 12,
        fat: 2,
        vitaminC: 0.06,
        iron: 0.002,
        calcium: 0,
        zinc: null,
      },
      confirmedFields: ['nutrients'],
    });
  } finally {
    await client.end();
  }
  await logMeal(request, account.token, foodId, 100, 'g');
  await signInMemberUi(page, account.email);
  await page.goto('/nutricao?parte=refeicoes');

  const entry = page.getByTestId(/^diary-entry-/u).filter({ hasText: 'Alimento Auditoria' });
  await expect(entry).toBeVisible();
  // The line shows the macros, never the raw nutrient dump of the snapshot.
  // 029/FR-004 rounds them to whole grams in the row.
  await expect(entry).toContainText('P 10 · C 12 · G 2');
  await expect(entry).toContainText('120 kcal');
  await expect(entry).not.toContainText('vitaminC');
  await expect(entry).not.toContainText('Vitamina C');
  await entry.getByTestId(/^diary-open-/u).click();
  const disclosure = entry.getByTestId(/^diary-detail-/u);
  // 014/FR-008 changed the unit of both from grams to milligrams.
  await expect(disclosure).toContainText('Vitamina C 0,06 mg');
  await expect(disclosure).toContainText('Ferro 0,002 mg');
  await expect(disclosure.getByRole('listitem')).toHaveCount(2);
  await expect(entry).not.toContainText('Cálcio');
});

test('AC-002.1: the Meta screen reads numbers with a decimal comma and dates as day/month/year', async ({ page, request }) => {
  test.setTimeout(180_000);
  const account = await member(request, 'audit-target');
  await setProfile(request, account.token, {
    biologicalSex: 'male', birthDay: '1990-05-10', heightCm: 178, activity: 'moderate',
  });
  await logWeight(request, account.token, 82.4);
  await signInMemberUi(page, account.email);
  await page.goto('/nutricao/avaliacao');

  const basal = page.getByTestId('nutrition-basal');
  await expect(basal).toContainText(/\d{1,3}(?:\.\d{3})*,\d kcal/u);
  await expect(basal).not.toContainText(/\d\.\d kcal/u);
  const source = page.getByTestId('nutrition-weight-source');
  await expect(source).toContainText(/Peso de \d{2}\/\d{2}\/\d{4}: 82,4 kg/u);
});

test('AC-005.1: every Estimativa placeholder and hint is in Portuguese', async ({ page, request }) => {
  test.setTimeout(180_000);
  const account = await member(request, 'audit-estimate');
  await signInMemberUi(page, account.email);
  await page.goto('/estimativa');

  await expect(page.getByLabel('Frequência')).toHaveValue('');
  await page.getByLabel('Frequência').click();
  await expect(page.getByRole('option', { name: 'diária', exact: true })).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(page.getByText('Exemplo: 28 dias.')).toBeVisible();
  await expect(page.getByRole('button', { name: '250 mcg' })).toHaveCount(0);
  const placeholders = await page.locator('input[placeholder]').evaluateAll(
    (inputs) => inputs.map((input) => input.getAttribute('placeholder') ?? ''),
  );
  expect(placeholders).not.toContain('daily');
  expect(placeholders).not.toContain('28 days');
});

test.describe('phone viewport', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test('AC-003.1: the bottom navigation shows Hoje, Agenda, Treinos and Nutrição, all working', async ({ page, request }) => {
    test.setTimeout(180_000);
    const account = await member(request, 'audit-nav');
    await signInMemberUi(page, account.email);

    const nav = page.getByRole('navigation', { name: 'Atalhos' });
    await expect(nav.getByRole('link', { name: 'Hoje' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Agenda' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Treinos' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Nutrição' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Protocolos' })).toBeHidden();

    await nav.getByRole('link', { name: 'Agenda' }).click();
    await expect(page).toHaveURL(/\/agenda$/u);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await nav.getByRole('link', { name: 'Treinos' }).click();
    await expect(page).toHaveURL(/\/treinos$/u);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await nav.getByRole('link', { name: 'Nutrição' }).click();
    await expect(page).toHaveURL(/\/nutricao$/u);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await nav.getByRole('link', { name: 'Hoje' }).click();
    await expect(page).toHaveURL(/\/hoje$/u);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  });

  test('AC-004.1 + AC-006.1: Agenda and Estoque fit the phone; no phantom line under the product name', async ({ page, request }) => {
    test.setTimeout(180_000);
    const noShelf = { sealedShelfDays: null, reconstitutedShelfDays: null };
    const product = await publishProduct(request, noShelf);
    const account = await member(request, 'audit-fit');
    await signInMemberUi(page, account.email);

    // An item without nickname and without batch: the name cell keeps a single line.
    await page.goto('/estoque');
    await page.getByRole('button', { name: 'Adicionar item' }).click();
    await choose(page.getByLabel('Produto'), { label: product.name });
    await page.getByLabel('Quantidade total (mg)').fill('10');
    await page.getByLabel('Precisa reconstituir').uncheck();
    await choose(page.getByLabel('Protocolo'), 'ad-hoc');
    await page.getByRole('button', { name: 'Salvar item' }).click();
    await expect(page.getByRole('status')).toHaveText('Item adicionado ao estoque.');
    const row = page.getByTestId('inventory-row').filter({ hasText: product.name });
    await expect(row).toBeVisible();
    const nameCell = row.locator('td').first();
    await expect(nameCell.locator('p')).toHaveCount(1);
    await expect(nameCell).not.toContainText('_');
    await expect(nameCell).not.toContainText('—');
    // The table region scrolls horizontally instead of stretching the page.
    await expect(page.locator('.overflow-x-auto').first()).toBeVisible();
    await expectNoHorizontalScroll(page);

    await page.goto('/agenda');
    await expect(page.getByTestId('protocol-row').filter({ hasText: product.name })).toBeVisible();
    await expectNoHorizontalScroll(page);
  });

  test('Pedidos, Progresso and Compartilhar fit the phone', async ({ page, request }) => {
    test.setTimeout(180_000);
    const product = await publishProduct(request, {
      sealedShelfDays: null, reconstitutedShelfDays: null,
    });
    const account = await member(request, 'audit-actions');
    await signInMemberUi(page, account.email);

    await page.goto('/progresso');
    await expect(page.getByLabel('Membro')).not.toHaveValue('');
    await page.getByLabel('Dia').fill(new Date().toLocaleDateString('en-CA'));
    await page.getByLabel('Peso (kg)').fill('70');
    await page.getByRole('button', { name: 'Salvar peso' }).click();
    await expect(page.getByRole('status')).toHaveText('Peso salvo.');
    await expect(page.getByRole('button', { name: 'Alterar peso' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Anexar foto' }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Excluir peso' })).toBeVisible();
    await expectNoHorizontalScroll(page);

    await page.goto('/compartilhar');
    await expect(page.getByRole('button', { name: 'Compartilhar sessões' })).toBeVisible();
    await expect(page.getByTestId('calendar-generate')).toHaveText('Gerar link');
    await expectNoHorizontalScroll(page);

    await page.goto('/pedidos');
    const today = new Date().toLocaleDateString('en-CA');
    await page.getByLabel('Data do pedido').fill(today);
    await choose(page.getByLabel('Produto'), { label: product.name });
    await page.getByLabel('Quantidade').fill('1');
    await page.getByLabel('mg por unidade').fill('5');
    await page.getByLabel('Custo (US$)').fill('10');
    await page.getByRole('button', { name: 'Registrar pedido' }).click();
    await expect(page.getByRole('status')).toHaveText('Pedido registrado.');
    await expect(page.getByRole('button', { name: 'Cancelar pedido' })).toBeVisible();
    await expectNoHorizontalScroll(page);
  });
});
