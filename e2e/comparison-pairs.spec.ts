import { expect, test } from '@playwright/test';
import confirmOfficeWrite from './office-write';
import { origins } from './origins';
import { createOperator, operatorPassword } from './support';

// 003/FR-028 (T-125, AC-028.1): an editor curates comparison pairs of a product category on the
// real Categorias screen; the seventh pair is refused, and the public route lists the pairs.

const { backoffice, api } = origins;

test('XNU-51 an editor curates six pairs and the seventh is refused', async ({ page, request }) => {
  test.setTimeout(180_000);
  const editor = createOperator('catalog editor');
  const signIn = await request.post(`${api}/v1/admin/auth/sign-in`, {
    data: { email: editor, password: operatorPassword },
  });
  const { token } = await signIn.json() as { token: string };
  const headers = { authorization: `Bearer ${token}` };
  const suffix = Date.now().toString(36);
  // The categories screen lists by Portuguese name and pages at 25 rows; a digit prefix keeps
  // the new row on the first page no matter how full the suite's shared database already is.
  const category = await request.post(`${api}/v1/admin/content/categories/product`, {
    headers,
    data: {
      slug: `pares-${suffix}`, namePt: `0 Pares ${suffix}`, nameEn: `Pairs ${suffix}`, color: null,
    },
  });
  const { id: categoryId } = await category.json() as { id: string };
  const indexes = Array.from({ length: 5 }, (_, index) => index);
  const names = await indexes.reduce(async (previous, index) => {
    const done = await previous;
    const slug = `par-${suffix}-${index}`;
    const created = await request.post(`${api}/v1/admin/catalog/products`, {
      headers,
      data: {
        slug,
        name: `Par ${suffix} ${index}`,
        type: 'peptide',
        categoryId,
        facts: {
          evidenceGrade: null,
          safetyGrade: null,
          regulatoryStatus: null,
          halfLife: null,
          vialSize: null,
          commonDose: null,
          primaryRoute: null,
          storageTemperature: null,
          needsRefrigeration: false,
          sealedShelfDays: 365,
          reconstitutedShelfDays: 30,
        },
        texts: { summary: { pt: 'Resumo', en: 'Summary' } },
      },
    });
    expect(created.status(), await created.text()).toBe(201);
    const { id } = await created.json() as { id: string };
    expect((await request.post(`${api}/v1/admin/catalog/products/${id}/publish`, { headers, data: {} })).status())
      .toBe(200);
    return [...done, `Par ${suffix} ${index}`];
  }, Promise.resolve([] as string[]));

  await page.goto(`${backoffice}/entrar`);
  await page.getByLabel('E-mail').fill(editor);
  await page.getByLabel('Senha').fill(operatorPassword);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page).toHaveURL(/\/painel$/u);
  await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Categorias' }).click();
  await page.getByTestId(`category-row-pares-${suffix}`).getByRole('button', { name: `Pares de 0 Pares ${suffix}` }).click();
  const drawer = page.getByTestId('pairs-drawer');

  const combos: [number, number][] = [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]];
  await combos.reduce(async (previous, [a, b], index) => {
    await previous;
    await drawer.getByLabel('Primeiro produto').selectOption({ label: names[a]! });
    await drawer.getByLabel('Segundo produto').selectOption({ label: names[b]! });
    await drawer.getByRole('button', { name: 'Adicionar par' }).click();
    await confirmOfficeWrite(page);
    // Wait for the new row: the message of the previous add is already on screen.
    await expect(drawer.getByTestId('pairs-list').getByRole('listitem')).toHaveCount(index + 1);
    await expect(drawer.getByTestId('pairs-message')).toHaveText('Par adicionado.');
  }, Promise.resolve());
  await expect(drawer).toContainText('6 de 6 pares sugeridos no site');

  await drawer.getByLabel('Primeiro produto').selectOption({ label: names[3]! });
  await drawer.getByLabel('Segundo produto').selectOption({ label: names[4]! });
  await drawer.getByRole('button', { name: 'Adicionar par' }).click();
  await confirmOfficeWrite(page);
  await expect(drawer.getByTestId('pairs-message')).toHaveText('Esta categoria já tem 6 pares. Remova um antes de adicionar outro.');
  await expect(drawer.getByTestId('pairs-list').getByRole('listitem')).toHaveCount(6);

  const shown = await request.get(`${api}/v1/public/catalog/categories/pares-${suffix}/pairs`);
  expect((await shown.json() as { pairs: unknown[] }).pairs).toHaveLength(6);

  await drawer.getByRole('listitem').filter({ hasText: names[0]! }).filter({ hasText: names[1]! })
    .getByRole('button', { name: /^Remover/u })
    .click();
  await confirmOfficeWrite(page, true);
  await expect(drawer).toContainText('5 de 6 pares sugeridos no site');
});
