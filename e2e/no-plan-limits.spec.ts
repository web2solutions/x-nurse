import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { confirmationLink, publishProduct } from './support';
import choose from './choice';

// 001/FR-032 + AC-032.1 and 001/FR-033 + AC-033.1 (T-026, T-126): the account uses the whole
// product — nothing is refused because of a plan, and no card or checkout ever appears. Real
// screens, real API, real Postgres. The 1.000.000 mg ceiling in the contracts is input
// validation, not a plan limit: the screens accept it and nothing asks for payment.

test('AC-033.1 sign-up and sign-in ask for no card and open no checkout', async ({ page, request }) => {
  test.setTimeout(120_000);
  const email = `e2e-${randomUUID()}@example.test`;
  const password = 'uma frase longa e segura';

  // The sign-up screen states the promise and asks only for e-mail, password, and terms.
  await page.goto('/criar-conta');
  await expect(page.getByText('Grátis, sem cartão.')).toBeVisible();
  await expect(page.getByLabel(/cartão/i)).toHaveCount(0);
  await expect(page.getByLabel(/plano|pagamento|assinatura/i)).toHaveCount(0);

  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Criar conta' }).click();
  // Creating the account goes straight to the e-mail check — no payment screen opens.
  await expect(page.getByText('Verifique seu e-mail')).toBeVisible();
  await expect(page.getByText(/pagamento|assinatura|plano (gratuito|pago|pro|premium)/iu)).toHaveCount(0);

  await page.goto(await confirmationLink(request, email));
  await expect(page.getByText('E-mail confirmado')).toBeVisible();

  await page.goto('/entrar');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/hoje$/u);

  // The signed-in shell has no plan, upgrade, or payment entry point in its navigation.
  await expect(page.getByRole('link', { name: /pagamento|assinatura|assinar|upgrade|plano/iu })).toHaveCount(0);
  // Payment-ish paths do not exist: a visitor of them gets the not-found page, not a paywall.
  await ['/checkout', '/pagamento', '/planos', '/assinar', '/upgrade']
    .reduce<Promise<void>>((chain, path) => chain.then(async () => {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: 'Página não encontrada' })).toBeVisible();
  }), Promise.resolve());
});

test('AC-032.1 creating items, cycles, and use records is never refused because of a plan', async ({ page, request }) => {
  test.setTimeout(180_000);
  // Three published products so each item opens its own cycle (001/FR-013 allows one open
  // cycle per substance and member); the quantity is the contract maximum on every item.
  const products = await Promise.all([
    publishProduct(request, { sealedShelfDays: 365, reconstitutedShelfDays: 60 }),
    publishProduct(request, { sealedShelfDays: 365, reconstitutedShelfDays: 60 }),
    publishProduct(request, { sealedShelfDays: 365, reconstitutedShelfDays: 60 }),
  ]);

  const email = `e2e-${randomUUID()}@example.test`;
  const password = 'uma frase longa e segura';
  await page.goto('/criar-conta');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page.getByText('Verifique seu e-mail')).toBeVisible();
  await page.goto(await confirmationLink(request, email));
  await expect(page.getByText('E-mail confirmado')).toBeVisible();
  await page.goto('/entrar');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/hoje$/u);

  await page.getByRole('link', { name: 'Estoque' }).first().click();
  await expect(page).toHaveURL(/\/estoque$/u);

  // The contract ceiling (1.000.000 mg) saves like any other amount — no plan check refuses it.
  await products.reduce<Promise<void>>((chain, product, index) => chain.then(async () => {
    await page.getByRole('button', { name: 'Adicionar item' }).click();
    await choose(page.getByLabel('Produto'), { label: product.name });
    await page.getByLabel('Quantidade total (mg)').fill('1000000');
    await page.getByLabel('Lote').fill(`L-${index}`);
    await choose(page.getByLabel('Protocolo'), 'ad-hoc');
    await page.getByRole('button', { name: 'Salvar item' }).click();
    await expect(page.getByRole('status')).toHaveText('Item adicionado ao estoque.');
    const row = page.getByTestId('inventory-row').filter({ hasText: product.name });
    await expect(row.getByTestId('remaining')).toHaveText('1.000.000 mg de 1.000.000 mg');
  }), Promise.resolve());
  await expect(page.getByTestId('inventory-row')).toHaveCount(3);

  // A use record of half a million mg is accepted too — records are not capped by any plan.
  // (Use opens on an in-use item, so the first item is reconstituted first.)
  const first = page.getByTestId('inventory-row').filter({ hasText: products[0]!.name });
  await first.getByRole('button', { name: 'Reconstituir' }).click();
  await page.getByLabel('Volume do diluente (ml)').fill('2');
  const today = await page.evaluate(() => new Intl.DateTimeFormat('en-CA').format(new Date()));
  await page.getByLabel('Data da reconstituição').fill(today);
  await page.getByRole('button', { name: 'Confirmar reconstituição' }).click();
  await expect(page.getByRole('status')).toHaveText(`${products[0]!.name} reconstituído.`);
  await expect(first.getByTestId('remaining')).toHaveText('1.000.000 mg de 1.000.000 mg');
  await first.getByRole('button', { name: 'Registrar uso' }).click();
  await page.getByLabel('Quantidade usada (mg)').fill('500000');
  await page.getByRole('button', { name: 'Registrar uso' }).last().click();
  await expect(page.getByRole('status')).toHaveText('Uso registrado.');
  await expect(first.getByTestId('remaining')).toHaveText('500.000 mg de 1.000.000 mg');

  // Everything survives a reload from the database.
  await page.reload();
  await expect(page.getByTestId('inventory-row')).toHaveCount(3);
  await expect(page.getByTestId('inventory-row').filter({ hasText: products[0]!.name })
    .getByTestId('remaining')).toHaveText('500.000 mg de 1.000.000 mg');
});
