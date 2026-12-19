import { expect, test } from '@playwright/test';
import { publishProduct, signUpCustomer } from './support';
import choose from './choice';

// XNU-175: member-owned injection sites (001/FR-022, FR-044, AC-022.1, AC-044.1; decision
// 0019 item 18). Real screens, real API, real Postgres: the person adds a site in the customer
// app and the per-substance rotation uses it — after a shot recorded on the last system site,
// the next suggestion is the added site, not the wrapped start.

test('AC-044.1 adding a site in the app makes the rotation suggest it', async ({ page, request }) => {
  test.setTimeout(180_000);
  const product = await publishProduct(request, {
    sealedShelfDays: 365, reconstitutedShelfDays: 60,
  });
  await signUpCustomer(page, request);

  // An in-use item opens the cycle.
  await page.getByRole('link', { name: 'Estoque' }).first().click();
  await page.getByRole('button', { name: 'Adicionar item' }).click();
  await choose(page.getByLabel('Produto'), { label: product.name });
  await page.getByLabel('Quantidade total (mg)').fill('10');
  await page.getByLabel('Lote').fill('L-175');
  await choose(page.getByLabel('Protocolo'), 'ad-hoc');
  await page.getByRole('button', { name: 'Salvar item' }).click();
  await expect(page.getByRole('status')).toHaveText('Item adicionado ao estoque.');

  const row = page.getByTestId('inventory-row').filter({ hasText: product.name });
  await row.getByRole('button', { name: 'Reconstituir' }).click();
  await page.getByLabel('Volume do diluente (ml)').fill('2');
  const today = await page.evaluate(() => new Intl.DateTimeFormat('en-CA').format(new Date()));
  await page.getByLabel('Data da reconstituição').fill(today);
  await page.getByRole('button', { name: 'Confirmar reconstituição' }).click();
  await expect(page.getByRole('status')).toHaveText(`${product.name} reconstituído.`);

  // Two doses today, so the advance of the rotation is visible on the second row.
  await page.getByRole('link', { name: 'Agenda' }).first().click();
  const protocol = page.getByTestId('protocol-row').filter({ hasText: product.name });
  await protocol.getByRole('button', { name: 'Editar' }).click();
  const editor = page.getByRole('dialog');
  await editor.getByLabel('Dose (mg)').fill('1');
  await editor.getByLabel('Horário', { exact: true }).fill('08:00');
  await editor.getByLabel('Segundo horário').fill('09:00');
  await page.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(page.getByRole('status')).toHaveText('Protocolo atualizado.');

  await page.getByRole('link', { name: 'Hoje' }).first().click();
  const morning = page.getByTestId('dose-row').filter({ hasText: '08:00' });
  const evening = page.getByTestId('dose-row').filter({ hasText: '09:00' });
  // No recorded site yet: the suggestion is the first of the sequence for both doses.
  await expect(morning.getByText('Sugerido: Abdômen esquerdo')).toBeVisible();
  await expect(evening.getByText('Sugerido: Abdômen esquerdo')).toBeVisible();

  // The person adds a site; it belongs to them and lands at the end of the rotation.
  await page.getByLabel('Novo local').fill('Panturrilha esquerda');
  await page.getByRole('button', { name: 'Adicionar local' }).click();
  await expect(page.getByRole('status')).toHaveText('Local de aplicação adicionado.');
  const added = page.getByTestId('site-row').filter({ hasText: 'Panturrilha esquerda' });
  await expect(added.getByText('Meu')).toBeVisible();
  await expect(page.getByTestId('site-row')).toHaveCount(9);

  // The first shot records the last system site of the sequence.
  await morning.getByRole('button', { name: /^Confirmar/u }).click();
  const chooser = page.getByRole('dialog');
  await expect(chooser).toBeVisible();
  await expect(chooser.getByLabel('Local da aplicação')).toHaveValue(/.+/u);
  await choose(chooser.getByLabel('Local da aplicação'), { label: 'Glúteo direito' });
  await chooser.getByRole('button', { name: 'Confirmar dose' }).click();
  await expect(morning.getByText('Feita')).toBeVisible();

  // The rotation now suggests the added site: without it, the sequence would have wrapped
  // back to the first system site.
  await expect(evening.getByText('Sugerido: Panturrilha esquerda')).toBeVisible();

  // Following the suggestion confirms the dose with the added site.
  await evening.getByRole('button', { name: /^Confirmar/u }).click();
  const follow = page.getByRole('dialog');
  await expect(follow.getByLabel('Local da aplicação')).toHaveValue(/.+/u);
  await follow.getByRole('button', { name: 'Confirmar dose' }).click();
  await expect(evening.getByText('Feita')).toBeVisible();
});

test('AC-022.1 a confirmation may ignore the suggestion without a site', async ({ page, request }) => {
  test.setTimeout(180_000);
  const product = await publishProduct(request, {
    sealedShelfDays: 365, reconstitutedShelfDays: 60,
  });
  await signUpCustomer(page, request);

  await page.getByRole('link', { name: 'Estoque' }).first().click();
  await page.getByRole('button', { name: 'Adicionar item' }).click();
  await choose(page.getByLabel('Produto'), { label: product.name });
  await page.getByLabel('Quantidade total (mg)').fill('10');
  await page.getByLabel('Lote').fill('L-175b');
  await choose(page.getByLabel('Protocolo'), 'ad-hoc');
  await page.getByRole('button', { name: 'Salvar item' }).click();
  await expect(page.getByRole('status')).toHaveText('Item adicionado ao estoque.');

  const row = page.getByTestId('inventory-row').filter({ hasText: product.name });
  await row.getByRole('button', { name: 'Reconstituir' }).click();
  await page.getByLabel('Volume do diluente (ml)').fill('2');
  const today = await page.evaluate(() => new Intl.DateTimeFormat('en-CA').format(new Date()));
  await page.getByLabel('Data da reconstituição').fill(today);
  await page.getByRole('button', { name: 'Confirmar reconstituição' }).click();
  await expect(page.getByRole('status')).toHaveText(`${product.name} reconstituído.`);

  await page.getByRole('link', { name: 'Agenda' }).first().click();
  const protocol = page.getByTestId('protocol-row').filter({ hasText: product.name });
  await protocol.getByRole('button', { name: 'Editar' }).click();
  const editor = page.getByRole('dialog');
  await editor.getByLabel('Dose (mg)').fill('1');
  await editor.getByLabel('Horário', { exact: true }).fill('08:00');
  await page.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(page.getByRole('status')).toHaveText('Protocolo atualizado.');

  // Ignoring the suggestion: "Sem local" confirms without recording a site (001/FR-022).
  await page.getByRole('link', { name: 'Hoje' }).first().click();
  const dose = page.getByTestId('dose-row').filter({ hasText: product.name });
  await expect(dose.getByText('Sugerido: Abdômen esquerdo')).toBeVisible();
  await dose.getByRole('button', { name: /^Confirmar/u }).click();
  const chooser = page.getByRole('dialog');
  await choose(chooser.getByLabel('Local da aplicação'), '');
  await chooser.getByRole('button', { name: 'Confirmar dose' }).click();
  await expect(dose.getByText('Feita')).toBeVisible();
});
