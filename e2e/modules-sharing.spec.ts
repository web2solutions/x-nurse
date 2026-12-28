import { expect, test } from '@playwright/test';
import { origins } from './origins';
import { publishProduct, signUpCustomer } from './support';
import choose from './choice';

// 012 (FR-040..FR-042): the Compartilhar screen generates and revokes a read-only protocol link
// and the public calendar token; the visitor pages open without a session. Real screens, real
// API, real Postgres.

test('AC-040.1 AC-041.1 public protocol link and calendar token, revoked on demand', async ({ page, request, browser }) => {
  test.setTimeout(180_000);
  const product = await publishProduct(request, {
    sealedShelfDays: null, reconstitutedShelfDays: null,
  });
  await signUpCustomer(page, request);

  await page.getByRole('link', { name: 'Estoque' }).first().click();
  await page.getByRole('button', { name: 'Adicionar item' }).click();
  await choose(page.getByLabel('Produto'), { label: product.name });
  await choose(page.getByLabel('Forma'), 'liquid');
  await page.getByLabel('Concentração (mg/ml)').fill('2,5');
  await page.getByLabel('Volume (ml)').fill('4');
  await page.getByLabel('Lote').fill('L-1');
  await choose(page.getByLabel('Protocolo'), 'ad-hoc');
  await page.getByRole('button', { name: 'Salvar item' }).click();
  await expect(page.getByRole('status')).toHaveText('Item adicionado ao estoque.');
  const item = page.getByTestId('inventory-row').filter({ hasText: product.name });
  await item.getByRole('button', { name: 'Abrir' }).click();
  await expect(item.getByText('Em uso')).toBeVisible();

  // A dose and a time, so the public calendar lists the substance.
  await page.getByRole('link', { name: 'Agenda' }).first().click();
  const protocol = page.getByTestId('protocol-row').filter({ hasText: product.name });
  await protocol.getByRole('button', { name: 'Editar' }).click();
  const editor = page.getByRole('dialog');
  await editor.getByLabel('Dose (mg)').fill('0,5');
  await editor.getByLabel('Horário', { exact: true }).fill('08:00');
  await page.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(page.getByRole('status')).toHaveText('Protocolo atualizado.');

  // The protocol link: generated once, opened by a sessionless visitor, revoked (AC-040.1).
  await page.getByRole('link', { name: 'Compartilhar' }).first().click();
  await choose(page.getByLabel('Protocolo'), { label: product.name });
  await page.locator('form').filter({ has: page.getByLabel('Protocolo') }).getByRole('button', { name: 'Gerar link' }).click();
  await expect(page.getByRole('status')).toHaveText('Link do protocolo pronto.');
  const linkRow = page.getByTestId('link-row').filter({ hasText: product.name });
  await expect(linkRow).toContainText('Ativo');
  const linkAddress = await linkRow.getByLabel(/Endereço público/u).inputValue();
  expect(linkAddress).toContain('/p/protocolo/');
  const token = /\/p\/protocolo\/([\w-]+)/u.exec(linkAddress)?.[1];
  expect(token).toBeTruthy();

  const visitorContext = await browser.newContext({ locale: 'pt-BR' });
  const visitor = await visitorContext.newPage();
  // 005/FR-013: the generated address points at the public site; the visitor is sessionless.
  expect(linkAddress).toContain(`${origins.site}/p/protocolo/`);
  await visitor.goto(linkAddress);
  await expect(visitor.getByTestId('public-protocol')).toContainText(product.name);
  await expect(visitor.getByTestId('public-protocol')).toContainText('0,5');
  await expect(visitor.getByTestId('public-protocol')).toContainText('08:00');

  await linkRow.getByRole('button', { name: 'Revogar' }).click();
  await expect(page.getByRole('status')).toHaveText('Link revogado.');
  await expect(linkRow).toContainText('Revogado');
  await visitor.goto(linkAddress);
  await expect(visitor.getByTestId('public-protocol-missing')).toBeVisible();

  // The calendar token: generated, lists the next seven days, revoked (AC-041.1).
  await page.getByTestId('calendar-generate').click();
  await expect(page.getByRole('status')).toHaveText('Agenda pública gerada.');
  const address = await page.getByLabel('Endereço público da agenda').inputValue();
  const calendarToken = /\/p\/agenda\/([\w-]+)/u.exec(address)?.[1];
  expect(calendarToken).toBeTruthy();
  await visitor.goto(`/p/agenda/${calendarToken}`);
  const feed = visitor.getByTestId('public-calendar');
  await expect(visitor.getByRole('heading', { name: 'Próximos 7 dias' })).toBeVisible();
  await expect(feed).toContainText(product.name);
  await expect(feed).toContainText('08:00');

  await page.getByTestId('calendar-active').getByRole('button', { name: 'Revogar' }).click();
  await expect(page.getByRole('status')).toHaveText('Agenda pública revogada.');
  await visitor.goto(`/p/agenda/${calendarToken}`);
  await expect(visitor.getByTestId('public-calendar-missing')).toBeVisible();
  await visitorContext.close();
});
