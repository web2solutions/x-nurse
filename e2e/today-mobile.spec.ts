import { expect, test, type Page } from '@playwright/test';
import { publishProduct, signUpCustomer } from './support';
import choose from './choice';

// XNU-107 (009/FR-003, 001/FR-018): the Today screen fits a phone. With no dose and with a
// scheduled dose, the page has no horizontal scroll and every dose action stays on screen.
// Real screen, real API, real Postgres.

test.use({ viewport: { width: 375, height: 812 } });

/** Elements wider than the viewport, for the failure message. */
async function overflow(page: Page) {
  return page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const wide = [...document.querySelectorAll('body *')]
      .filter((node) => node.getBoundingClientRect().right > width + 0.5)
      .slice(0, 5)
      .map((node) => `${node.tagName.toLowerCase()}.${(node.getAttribute('class') ?? '').slice(0, 50)}`);
    return { scroll: document.documentElement.scrollWidth, width, wide };
  });
}

async function expectNoHorizontalScroll(page: Page) {
  const result = await overflow(page);
  expect(result.scroll, JSON.stringify(result.wide)).toBeLessThanOrEqual(result.width);
}

test('the Today screen has no horizontal scroll on a phone, empty and with a dose (XNU-107)', async ({ page, request }) => {
  test.setTimeout(180_000);
  const noShelf = { sealedShelfDays: null, reconstitutedShelfDays: null };
  const product = await publishProduct(request, noShelf);
  await signUpCustomer(page, request);

  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expectNoHorizontalScroll(page);

  await page.getByRole('link', { name: 'Estoque' }).first().click();
  await page.getByRole('button', { name: 'Adicionar item' }).click();
  await choose(page.getByLabel('Produto'), { label: product.name });
  await page.getByLabel('Quantidade total (mg)').fill('10');
  await page.getByLabel('Precisa reconstituir').uncheck();
  await page.getByLabel('Lote').fill('M-1');
  await choose(page.getByLabel('Protocolo'), 'ad-hoc');
  await page.getByRole('button', { name: 'Salvar item' }).click();
  await expect(page.getByRole('status')).toHaveText('Item adicionado ao estoque.');
  const item = page.getByTestId('inventory-row').filter({ hasText: product.name });
  await item.getByRole('button', { name: 'Abrir' }).click();
  await expect(item.getByText('Em uso')).toBeVisible();

  await page.getByRole('link', { name: 'Agenda' }).first().click();
  const protocol = page.getByTestId('protocol-row').filter({ hasText: product.name });
  await protocol.getByRole('button', { name: 'Editar' }).click();
  const editor = page.getByRole('dialog');
  await editor.getByLabel('Dose (mg)').fill('0,5');
  await editor.getByLabel('Horário', { exact: true }).fill('08:00');
  await page.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(page.getByRole('status')).toHaveText('Protocolo atualizado.');

  await page.getByRole('link', { name: 'Hoje' }).first().click();
  const dose = page.getByTestId('dose-row').filter({ hasText: product.name });
  await expect(dose.getByText('Pendente')).toBeVisible();
  await expectNoHorizontalScroll(page);
  const confirm = dose.getByRole('button', { name: /^Confirmar/u });
  await expect(confirm).toBeInViewport({ ratio: 1 });
  await confirm.focus();
  await expect(confirm).toBeFocused();
  await confirm.click();
  // The suggestion dialog opens (001/FR-022, XNU-175); submitting keeps the suggested site.
  await page.getByRole('button', { name: 'Confirmar dose' }).click();
  await expect(dose.getByText('Feita')).toBeVisible();
  await expectNoHorizontalScroll(page);
  await expect(dose.getByRole('button', { name: /^Desfazer/u })).toBeInViewport({ ratio: 1 });
});
