import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import confirmOfficeWrite from './office-write';
import { origins } from './origins';
import {
  createOperator, operatorPassword, publishProduct,
} from './support';
import { totp } from './training-support';

// 003/FR-027 (T-124, AC-027.1): a catalog editor creates and renames product and guide
// categories on the real screen, deletes an unused one by typing its name, and cannot delete a
// category a product uses (the screen disables it and the API refuses). Support only reads.

const { backoffice, api } = origins;

async function officeSignIn(page: Page, email: string, enroll: boolean): Promise<void> {
  await page.goto(`${backoffice}/entrar`);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(operatorPassword);
  await page.getByRole('button', { name: 'Continuar' }).click();
  if (enroll) {
    const secret = (await page.getByTestId('totp-secret').textContent())!.trim();
    await page.getByLabel('Código').fill(totp(secret));
    await page.getByRole('button', { name: 'Verificar' }).click();
  }
  await expect(page).toHaveURL(/\/painel$/u);
}

test('XNU-51 an editor manages categories and cannot delete one in use', async ({ page, request }) => {
  test.setTimeout(180_000);
  const suffix = randomUUID().slice(0, 6);
  const editor = createOperator('catalog editor');
  await officeSignIn(page, editor, false);
  await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Categorias' }).click();

  // A new product category, then a rename. The list is ordered by the Portuguese name and
  // pages at 25 rows, so a digit prefix keeps the new row on the first page no matter how
  // full the suite's shared database already is (the same pattern as the axe spec).
  await page.getByRole('button', { name: 'Nova categoria' }).click();
  const form = page.getByRole('dialog', { name: 'Nova categoria' });
  await form.getByLabel('Nome em português').fill(`0 Hormônios ${suffix}`);
  await form.getByLabel('Nome em inglês').fill(`0 Hormones ${suffix}`);
  await expect(form.getByLabel('Identificador')).toHaveValue(`0-hormonios-${suffix}`);
  await form.getByRole('button', { name: 'Salvar categoria' }).click();
  await confirmOfficeWrite(page);
  await expect(page.getByTestId('categories-notice')).toContainText(`Categoria “0 Hormônios ${suffix}” criada.`);
  const row = page.getByTestId(`category-row-0-hormonios-${suffix}`);
  await expect(row).toContainText('0 produtos');
  await row.getByRole('button', { name: 'Editar' }).click();
  const edit = page.getByRole('dialog', { name: 'Editar categoria' });
  await edit.getByLabel('Nome em português').fill(`0 Hormônios e peptídeos ${suffix}`);
  await edit.getByRole('button', { name: 'Salvar categoria' }).click();
  await confirmOfficeWrite(page);
  await expect(row).toContainText(`0 Hormônios e peptídeos ${suffix}`);

  // A guide category is deleted after typing its name.
  await page.getByRole('tab', { name: 'Guia' }).click();
  await page.getByRole('button', { name: 'Nova categoria' }).click();
  await page.getByLabel('Nome em português').fill(`0 Preparo ${suffix}`);
  await page.getByLabel('Nome em inglês').fill(`0 Preparation ${suffix}`);
  await expect(page.getByLabel('Cor')).toHaveCount(0);
  await page.getByRole('button', { name: 'Salvar categoria' }).click();
  await confirmOfficeWrite(page);
  const guide = page.getByTestId(`category-row-0-preparo-${suffix}`);
  await guide.getByRole('button', { name: 'Excluir' }).click();
  const confirm = page.getByRole('dialog', { name: 'Excluir esta categoria?' });
  await confirm.getByLabel('Digite para confirmar').fill(`0 Preparo ${suffix}`);
  await confirm.getByRole('button', { name: 'Excluir categoria' }).click();
  await expect(page.getByTestId('categories-notice')).toContainText(`Categoria “0 Preparo ${suffix}” excluída.`);
  await expect(guide).toHaveCount(0);

  // AC-027.1: a category a product uses cannot be deleted.
  const shelf = { sealedShelfDays: 365, reconstitutedShelfDays: 30 };
  const product = await publishProduct(request, shelf);
  const used = `cat-${product.slug.slice('e2e-'.length)}`;
  const signedIn = await request.post(`${api}/v1/admin/auth/sign-in`, {
    data: { email: editor, password: operatorPassword },
  });
  const { token } = await signedIn.json() as { token: string };
  const headers = { authorization: `Bearer ${token}` };
  const listed = await request.get(`${api}/v1/admin/content/categories/product`, { headers });
  const { categories } = await listed.json() as {
    categories: { id: string; slug: string; nameEn: string; color: string | null }[];
  };
  const target = categories.find((category) => category.slug === used)!;
  // publishProduct's category sorts inside the long "Categoria …" block of the shared suite
  // database; rename it through the same admin API the screen uses so the row also stays on
  // the first page. The slug does not change.
  const renamed = await request.put(`${api}/v1/admin/content/categories/product/${target.id}`, {
    headers,
    data: {
      slug: used, namePt: `0 Categoria usada ${suffix}`, nameEn: target.nameEn, color: target.color,
    },
  });
  expect(renamed.status(), await renamed.text()).toBe(200);
  await page.getByRole('tab', { name: 'Produtos' }).click();
  const usedRow = page.getByTestId(`category-row-${used}`);
  await expect(usedRow).toContainText('1 produto');
  await expect(usedRow.getByRole('button', { name: 'Excluir' })).toBeDisabled();

  const refused = await request.delete(`${api}/v1/admin/content/categories/product/${target.id}`, { headers });
  expect(refused.status()).toBe(409);
  expect(await refused.json()).toMatchObject({ code: 'category_in_use' });
});

test('XNU-51 support reads categories without write controls', async ({ page }) => {
  test.setTimeout(120_000);
  await officeSignIn(page, createOperator('support'), true);
  await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Categorias' }).click();
  await expect(page.getByTestId('categories-table')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Nova categoria' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Excluir' })).toHaveCount(0);
});

test('003/T-106 FR-022: cancellation, rejection and retry each require a fresh decision', async ({ page }) => {
  await officeSignIn(page, createOperator('catalog editor'), false);
  await page.getByTestId('language-switch').click();
  await page.getByRole('navigation').getByRole('link', { name: 'Categories' }).first().click();
  const suffix = randomUUID().slice(0, 8);
  const name = `0 Retry ${suffix}`;
  const writes: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().endsWith('/content/categories/product')) {
      writes.push(request.url());
    }
  });
  const newCategory = page.getByRole('button', { name: 'New category' });
  const form = page.getByRole('dialog', { name: 'New category' });
  const save = form.getByRole('button', { name: 'Save category' });
  const fill = async (value: string) => {
    await newCategory.click();
    await form.getByLabel('Portuguese name').fill(value);
    await form.getByLabel('English name').fill(value);
    await save.click();
    await expect(page.getByTestId('write-target')).toHaveText(value);
  };
  await fill(name);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('write-target')).toHaveCount(0);
  await expect(form).toBeVisible();
  expect(writes).toHaveLength(0);
  await save.click();
  await confirmOfficeWrite(page);
  await expect(page.getByTestId(`category-row-0-retry-${suffix}`)).toBeVisible();
  expect(writes).toHaveLength(1);

  await fill(name);
  await confirmOfficeWrite(page);
  await expect(form.getByRole('alert')).toBeVisible();
  expect(writes).toHaveLength(2);
  await form.getByLabel('Portuguese name').fill(`${name} edited`);
  await form.getByLabel('English name').fill(`${name} edited`);
  await save.click();
  await expect(page.getByTestId('write-target')).toHaveText(`${name} edited`);
  expect(writes).toHaveLength(2);
  await confirmOfficeWrite(page);
  await expect(page.getByTestId(`category-row-0-retry-${suffix}-edited`)).toBeVisible();
  expect(writes).toHaveLength(3);
});
