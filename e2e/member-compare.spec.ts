import { expect, test, type APIRequestContext } from '@playwright/test';
import { origins } from './origins';
import choose from './choice';
import { operatorSession, signUpCustomer } from './support';

// 001/FR-029 (T-120, AC-029.1, XNU-215): the person compares two catalog products on the real
// member screen and sees the attributes side by side, with the mark that one of them is
// already in their inventory. Real screens, real API, real Postgres; the products are created
// and published through the admin API, the item is recorded through the Estoque screen, and
// the comparison itself runs on /comparar.

const { api } = origins;

/** Creates and publishes a product with the attributes the comparison shows. */
async function publishComparable(
  request: APIRequestContext,
  name: string,
  facts: { commonDose: string; primaryRoute: string; reconstitutedShelfDays: number },
  texts: { mechanism: string; benefits: string; risks: string },
): Promise<void> {
  const headers = { ...await operatorSession(request, 'catalog editor') };
  const suffix = Date.now().toString(36);
  const category = await request.post(`${api}/v1/admin/catalog/categories`, {
    headers,
    data: {
      slug: `comparar-${suffix}`, namePt: `Comparar ${suffix}`, nameEn: `Compare ${suffix}`, color: null,
    },
  });
  expect(category.status(), await category.text()).toBe(201);
  const { id: categoryId } = await category.json() as { id: string };
  const created = await request.post(`${api}/v1/admin/catalog/products`, {
    headers,
    data: {
      slug: `comparar-${suffix}`,
      name,
      type: 'peptide',
      categoryId,
      facts: {
        evidenceGrade: null,
        safetyGrade: null,
        regulatoryStatus: null,
        halfLife: null,
        vialSize: null,
        storageTemperature: null,
        needsRefrigeration: true,
        sealedShelfDays: 365,
        ...facts,
      },
      texts: {
        summary: { pt: 'Resumo', en: 'Summary' },
        mechanism: { pt: texts.mechanism, en: texts.mechanism },
        benefits: { pt: texts.benefits, en: texts.benefits },
        risks: { pt: texts.risks, en: texts.risks },
      },
    },
  });
  expect(created.status(), await created.text()).toBe(201);
  const { id } = await created.json() as { id: string };
  const published = await request.post(`${api}/v1/admin/catalog/products/${id}/publish`, { headers, data: {} });
  expect(published.status(), await published.text()).toBe(200);
}

test('AC-029.1 two products compare side by side with the in-inventory mark', async ({ page, request }) => {
  test.setTimeout(180_000);
  const suffix = Date.now().toString(36);
  const first = `Comparar A ${suffix}`;
  const second = `Comparar B ${suffix}`;
  await publishComparable(request, first, {
    commonDose: '250 mcg', primaryRoute: 'Subcutânea', reconstitutedShelfDays: 60,
  }, {
    mechanism: 'Sinaliza a recuperação muscular.',
    benefits: 'Recuperação mais rápida.',
    risks: 'Irritação no local da aplicação.',
  });
  await publishComparable(request, second, {
    commonDose: '500 mcg', primaryRoute: 'Intramuscular', reconstitutedShelfDays: 30,
  }, {
    mechanism: 'Mobiliza células-tronco.',
    benefits: 'Suporte à cicatrização.',
    risks: 'Sonolência logo após a aplicação.',
  });

  await signUpCustomer(page, request);

  // One of the two is in the person's inventory, recorded through the real Estoque screen.
  await page.getByRole('link', { name: 'Estoque' }).first().click();
  await expect(page).toHaveURL(/\/estoque$/u);
  await page.getByRole('button', { name: 'Adicionar item' }).click();
  await choose(page.getByLabel('Produto'), { label: first });
  await page.getByLabel('Quantidade total (mg)').fill('10');
  await choose(page.getByLabel('Protocolo'), 'ad-hoc');
  await page.getByRole('button', { name: 'Salvar item' }).click();
  await expect(page.getByRole('status')).toHaveText('Item adicionado ao estoque.');

  await page.getByRole('link', { name: 'Comparar' }).first().click();
  await expect(page).toHaveURL(/\/comparar$/u);
  await choose(page.getByTestId('compare-first'), { label: first });
  await choose(page.getByTestId('compare-second'), { label: second });

  // The attributes read side by side (001/FR-029).
  const table = page.getByTestId('compare-table');
  await expect(table.getByTestId('compare-head-a')).toHaveText(first);
  await expect(table.getByTestId('compare-head-b')).toHaveText(second);
  await expect(table.getByTestId('compare-type-a')).toHaveText('Peptídeo');
  await expect(table.getByTestId('compare-mechanism-a')).toHaveText('Sinaliza a recuperação muscular.');
  await expect(table.getByTestId('compare-mechanism-b')).toHaveText('Mobiliza células-tronco.');
  await expect(table.getByTestId('compare-benefits-a')).toHaveText('Recuperação mais rápida.');
  await expect(table.getByTestId('compare-benefits-b')).toHaveText('Suporte à cicatrização.');
  await expect(table.getByTestId('compare-risks-a')).toHaveText('Irritação no local da aplicação.');
  await expect(table.getByTestId('compare-risks-b')).toHaveText('Sonolência logo após a aplicação.');
  await expect(table.getByTestId('compare-dose-a')).toHaveText('250 mcg');
  await expect(table.getByTestId('compare-dose-b')).toHaveText('500 mcg');
  await expect(table.getByTestId('compare-route-a')).toHaveText('Subcutânea');
  await expect(table.getByTestId('compare-route-b')).toHaveText('Intramuscular');
  await expect(table.getByTestId('compare-shelf-a')).toHaveText('60 dias');
  await expect(table.getByTestId('compare-shelf-b')).toHaveText('30 dias');

  // The mark that the first product is already in the inventory, and the second is not.
  await expect(table.getByTestId('compare-stock-a')).toHaveText('Em seu estoque');
  await expect(table.getByTestId('compare-stock-b')).toHaveText('Não está no estoque');
});
