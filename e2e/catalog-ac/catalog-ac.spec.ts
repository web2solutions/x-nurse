import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { origins, ptPublicPath, ptSite } from '../origins';
import { createOperator, operatorPassword } from '../support';

// XNU-72 (005/T-008, T-009): the home and catalog acceptance criteria proven on a database no
// other suite writes, so the published counts are exact. Real screens, real API, real Postgres;
// products are created and published through the admin API as a catalog editor.

const { api, site } = origins;

type Published = { id: string; slug: string; name: string; archive: () => Promise<void> };

/** Signs in a fresh catalog editor and returns its authorization headers. */
async function editorHeaders(request: APIRequestContext): Promise<Record<string, string>> {
  const signIn = await request.post(`${api}/v1/admin/auth/sign-in`, {
    headers: { 'content-type': 'application/json' },
    data: { email: createOperator('catalog editor'), password: operatorPassword },
  });
  const { token } = await signIn.json() as { token: string };
  return {
    'content-type': 'application/json',
    authorization: `Bearer ${token}`,
  };
}

/** Creates a category and returns its id and slug. */
async function createCategory(
  request: APIRequestContext,
  headers: Record<string, string>,
  slug: string,
): Promise<{ id: string; slug: string }> {
  const created = await request.post(`${api}/v1/admin/catalog/categories`, {
    headers,
    data: {
      slug,
      namePt: `Categoria ${slug}`,
      nameEn: `Category ${slug}`,
      color: null,
    },
  });
  expect(created.status(), await created.text()).toBe(201);
  return created.json() as Promise<{ id: string; slug: string }>;
}

/**
 * Creates a peptide through the admin API and publishes it unless told otherwise.
 * `publish: false` leaves a real draft, which the public catalog must not show.
 */
async function createPeptide(
  request: APIRequestContext,
  headers: Record<string, string>,
  options: { name: string; slug: string; categoryId: string; publish?: boolean },
): Promise<Published> {
  const created = await request.post(`${api}/v1/admin/catalog/products`, {
    headers,
    data: {
      slug: options.slug,
      name: options.name,
      type: 'peptide',
      categoryId: options.categoryId,
      facts: {
        evidenceGrade: null,
        safetyGrade: null,
        regulatoryStatus: null,
        halfLife: null,
        vialSize: null,
        commonDose: null,
        primaryRoute: null,
        storageTemperature: null,
        needsRefrigeration: true,
        sealedShelfDays: 365,
        reconstitutedShelfDays: 30,
      },
      texts: { summary: { pt: 'Resumo', en: 'Summary' } },
    },
  });
  expect(created.status(), await created.text()).toBe(201);
  const { id } = await created.json() as { id: string };
  if (options.publish !== false) {
    const published = await request.post(`${api}/v1/admin/catalog/products/${id}/publish`, {
      headers,
      data: {},
    });
    expect(published.status(), await published.text()).toBe(200);
  }
  return {
    id,
    slug: options.slug,
    name: options.name,
    archive: async () => {
      const archived = await request.post(`${api}/v1/admin/catalog/products/${id}/archive`, {
        headers,
        data: {},
      });
      expect(archived.status(), await archived.text()).toBe(200);
    },
  };
}

test('005/AC-002.1 three published peptides and one draft list three items with the count 3', async ({ page, request }) => {
  test.setTimeout(180_000);
  const tag = randomUUID().slice(0, 8);
  const headers = await editorHeaders(request);
  const category = await createCategory(request, headers, `cat-contagem-${tag}`);
  const published = await Promise.all(['um', 'dois', 'tres'].map((ordinal, index) => createPeptide(
    request,
    headers,
    {
      name: `E2E Contagem ${tag} ${index}`,
      slug: `e2e-contagem-${tag}-${index}`,
      categoryId: category.id,
    },
  )));
  const draft = await createPeptide(request, headers, {
    name: `E2E Rascunho ${tag}`,
    slug: `e2e-rascunho-${tag}`,
    categoryId: category.id,
    publish: false,
  });

  try {
    // The public API itself sees the three published peptides and not the draft. The suite
    // runs files in parallel against one database, so another spec may publish its own
    // products while this one runs: assert on this test's tag, not on the whole list.
    const listed = await request.get(`${api}/v1/public/catalog/products?type=peptide`);
    expect(listed.status()).toBe(200);
    const { products } = await listed.json() as { products: { name: string }[] };
    const names = products.map((product) => product.name);
    expect(names.filter((name) => name.includes(tag)).sort())
      .toEqual(published.map((product) => product.name).sort());
    expect(names.some((name) => name === draft.name)).toBe(false);

    // Same isolation on the page: the search term keeps only this test's items, so the
    // result count and the links are deterministic. The hero heading counts every
    // published peptide and is global by design; only its shape is asserted here.
    await page.goto(`${ptSite(site, '/peptideos')}?q=${encodeURIComponent(`Contagem ${tag}`)}`);
    await expect(page.getByRole('heading', { level: 1, name: /\d+ peptídeos?/u })).toBeVisible();
    const rows = page.getByRole('list', { name: 'Peptídeos', exact: true });
    await expect(rows.getByRole('listitem')).toHaveCount(3);
    await Promise.all(published.map((product) => (
      expect(rows.getByRole('button', { name: new RegExp(product.name, 'u') })).toBeVisible()
    )));
    await expect(page.getByText(draft.name)).toHaveCount(0);
    await expect(page.locator('[data-design="product-card"]')).toHaveCount(0);
  } finally {
    await Promise.all(published.map((product) => product.archive()));
    await draft.archive();
  }
});

test('005/AC-002.3 the category filter lists only its products and the address carries the filter', async ({ page, request }) => {
  test.setTimeout(180_000);
  const tag = randomUUID().slice(0, 8);
  const headers = await editorHeaders(request);
  const first = await createCategory(request, headers, `cat-filtro-a-${tag}`);
  const second = await createCategory(request, headers, `cat-filtro-b-${tag}`);
  const inFirst = await Promise.all([0, 1].map((index) => createPeptide(
    request,
    headers,
    {
      name: `E2E Filtro A${index} ${tag}`,
      slug: `e2e-filtro-a${index}-${tag}`,
      categoryId: first.id,
    },
  )));
  const inSecond = await createPeptide(request, headers, {
    name: `E2E Filtro B ${tag}`,
    slug: `e2e-filtro-b-${tag}`,
    categoryId: second.id,
  });

  try {
    await page.goto(`${ptSite(site, '/peptideos')}`);
    const purpose = page.locator('[data-controls="desktop"] nav[aria-label="Objetivo"]')
      .getByRole('link', { name: /Categoria cat-filtro-a/u });
    await expect(async () => {
      await purpose.click({ timeout: 1_000 });
      await expect(page).toHaveURL(new RegExp(`[?&]categoria=${first.slug}`, 'u'), { timeout: 1_000 });
    }).toPass();
    await expect(page).toHaveURL(new RegExp(`[?&]categoria=${first.slug}`, 'u'));
    const rows = page.getByRole('list', { name: 'Peptídeos', exact: true });
    await expect(rows.getByRole('listitem')).toHaveCount(2);
    await Promise.all(inFirst.map((product) => (
      expect(rows.getByRole('button', { name: new RegExp(product.name, 'u') })).toBeVisible()
    )));
    await expect(page.getByText(inSecond.name)).toHaveCount(0);
  } finally {
    await Promise.all([...inFirst, inSecond].map((product) => product.archive()));
  }
});

test('005/AC-001.1 current behavior pinned: the home search opens the match or the search page, not the catalog', async ({ page, request }) => {
  test.setTimeout(180_000);
  const tag = randomUUID().slice(0, 8);
  const headers = await editorHeaders(request);
  const category = await createCategory(request, headers, `cat-busca-${tag}`);
  const product = await createPeptide(request, headers, {
    name: `BPC E2E ${tag}`,
    slug: `bpc-e2e-${tag}`,
    categoryId: category.id,
  });
  const miss = `zzbpc${tag}`;

  // Compile the search route while the API seeds run: a cold `next dev` compile under a
  // loaded machine takes longer than the default expect timeout, and the URL only
  // changes after the RSC response commits (measured at ~15.2s on this machine).
  await request.get(`${ptSite(site, '/busca')}?q=aquecimento`);

  try {
    await page.goto(ptSite(site, '/'));
    const search = page.locator('main').getByRole('search');
    const field = search.getByRole('combobox');
    await field.fill('bpc');
    // Enter only after the client state settled: the typeahead shows the matching record.
    await expect(page.getByRole('option', { name: /BPC E2E/u })).toBeVisible();
    await field.press('Enter');
    // The typeahead opens the matching product record directly; the product route can
    // still be compiling cold here, so the URL assertion gets the navigation budget.
    await expect(page).toHaveURL(new RegExp(`/pt/peptides/bpc-e2e-${tag}`, 'u'), { timeout: 90_000 });

    await page.goto(ptSite(site, '/'));
    const again = page.locator('main').getByRole('search');
    const secondField = again.getByRole('combobox');
    await secondField.fill(miss);
    // No match: the dropdown says Enter opens the search page.
    await expect(page.getByText('Nada publicado com esse texto. Enter abre a busca.')).toBeVisible();
    await secondField.press('Enter');
    // The submit lands on the site search page, not on a catalog.
    await expect(page).toHaveURL(
      new RegExp(`${ptPublicPath('/busca')}[?&]q=${miss}`, 'u'),
      { timeout: 90_000 },
    );
    await expect(page.getByRole('heading', { name: 'Buscar no catálogo' })).toBeVisible();
    await expect(page.getByText('Nada publicado contém esse texto.')).toBeVisible();
  } finally {
    await product.archive();
  }
});
