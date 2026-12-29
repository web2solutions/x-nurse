import { randomUUID } from 'node:crypto';
import {
  expect, test, type APIRequestContext, type Page,
} from '@playwright/test';
import confirmOfficeWrite from './office-write';
import { origins, ptPublicPath, ptSite } from './origins';
import { createOperator, operatorPassword } from './support';

// XNU-154 (005/FR-002, FR-008, FR-009, FR-010, FR-012): the public site reads glossary terms,
// guide articles, news, and comparison pairs from the editorial API. A term published in the
// backoffice appears on /glossario and disappears when withdrawn; the guide and the news page
// leave the navigation, the sitemap, and their addresses while nothing is published. Real
// screens, real API, real Postgres.

const { backoffice, api, site } = origins;

type EditorAuth = { email: string; headers: { authorization: string } };

async function editorToken(request: APIRequestContext): Promise<EditorAuth> {
  const email = createOperator('catalog editor');
  const signIn = await request.post(`${api}/v1/admin/auth/sign-in`, {
    data: { email, password: operatorPassword },
  });
  const { token } = await signIn.json() as { token: string };
  return { email, headers: { authorization: `Bearer ${token}` } };
}

async function editorSignIn(page: Page, email: string) {
  await page.goto(`${backoffice}/entrar`);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(operatorPassword);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page).toHaveURL(/\/painel$/u);
}

async function saveAndPublish(
  request: APIRequestContext,
  headers: { authorization: string },
  kind: string,
  draft: { slug: string; fields: Record<string, unknown> },
): Promise<string> {
  const created = await request.post(`${api}/v1/admin/editorial/${kind}`, { headers, data: draft });
  expect(created.status(), await created.text()).toBe(201);
  const { id } = await created.json() as { id: string };
  const published = await request.post(`${api}/v1/admin/editorial/${kind}/${id}/publish`, { headers, data: {} });
  expect(published.status(), await published.text()).toBe(200);
  return id;
}

async function withdraw(
  request: APIRequestContext,
  headers: { authorization: string },
  kind: string,
  id: string,
) {
  const answer = await request.post(`${api}/v1/admin/editorial/${kind}/${id}/withdraw`, { headers, data: {} });
  expect(answer.status(), await answer.text()).toBe(200);
}

async function sitemapXml(page: Page): Promise<string> {
  const response = await page.request.get(`${site}/sitemap.xml`);
  expect(response.status()).toBe(200);
  return response.text();
}

test('XNU-154 a term published in the backoffice appears on the site and disappears when withdrawn', async ({ page, request }) => {
  test.setTimeout(180_000);
  const suffix = randomUUID().slice(0, 6);
  const slug = `meia-vida-${suffix}`;
  const { email } = await editorToken(request);
  await editorSignIn(page, email);
  await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Glossário' }).click();
  await page.getByRole('button', { name: 'Novo termo' }).click();
  const editor = page.getByTestId('editorial-editor');
  await editor.getByLabel('Termo (PT)').fill(`Meia-vida ${suffix}`);
  await editor.getByLabel('Termo (EN)').fill(`Half-life ${suffix}`);
  await editor.getByLabel('Definição (PT)').fill('Tempo para a quantidade cair pela metade.');
  await editor.getByLabel('Definição (EN)').fill('Time for the amount to halve.');
  await editor.getByRole('button', { name: 'Salvar rascunho' }).click();
  await confirmOfficeWrite(page);
  await expect(editor.getByTestId('editorial-notice')).toContainText('Rascunho salvo');

  // The operator session lives in memory: the site is checked in a second tab so the
  // backoffice tab never reloads and stays signed in.
  const sitePage = await page.context().newPage();

  // The draft is not on the site yet.
  await sitePage.goto(`${ptSite(site, '/glossario')}`);
  await expect(sitePage.locator(`#${slug}`)).toHaveCount(0);

  await editor.getByRole('button', { name: 'Publicar' }).click();
  await page.getByRole('dialog', { name: 'Publicar no site?' }).getByRole('button', { name: 'Publicar' }).click();
  // Publishing awaits the API round-trip, the history refetch, and the signed site refresh;
  // on a busy machine that chain outlasts the default assertion wait.
  await expect(editor.getByTestId('editorial-notice'))
    .toHaveText('Publicado como versão 1.', { timeout: 60_000 });

  await sitePage.goto(`${ptSite(site, '/glossario')}`);
  const card = sitePage.locator(`#${slug}`);
  await expect(card).toBeVisible();
  await expect(card).toContainText(`Meia-vida ${suffix}`);
  await expect(card).toContainText('Tempo para a quantidade cair pela metade.');
  // AC-010.1: the glossary search finds the published term, by its English name too.
  await sitePage.getByLabel('Buscar termo').fill(`half-life ${suffix}`);
  await expect(card).toBeVisible();

  await editor.getByRole('button', { name: 'Retirar do ar' }).click();
  await page.getByRole('dialog', { name: 'Retirar do ar?' }).getByRole('button', { name: 'Retirar do ar' }).click();
  await expect(editor.getByTestId('editorial-notice'))
    .toHaveText('Retirado do ar. O histórico continua guardado.', { timeout: 60_000 });

  await sitePage.goto(`${ptSite(site, '/glossario')}`);
  await expect(sitePage.locator(`#${slug}`)).toHaveCount(0);
  await sitePage.close();
});

test('XNU-154 the guide and its article appear when published and leave when withdrawn (FR-002, AC-009.1)', async ({ page, request }) => {
  test.setTimeout(180_000);
  const suffix = randomUUID().slice(0, 6);
  const { headers } = await editorToken(request);
  const category = await request.post(`${api}/v1/admin/content/categories/guide`, {
    headers,
    data: {
      slug: `guia-${suffix}`, namePt: `Guia ${suffix}`, nameEn: `Guide ${suffix}`, color: null,
    },
  });
  expect(category.status(), await category.text()).toBe(201);
  const { id: categoryId } = await category.json() as { id: string };

  const productCategory = await request.post(`${api}/v1/admin/catalog/categories`, {
    headers,
    data: {
      slug: `cat-${suffix}`, namePt: `Categoria ${suffix}`, nameEn: `Category ${suffix}`, color: null,
    },
  });
  expect(productCategory.status(), await productCategory.text()).toBe(201);
  const { id: productCategoryId } = await productCategory.json() as { id: string };

  const product = await request.post(`${api}/v1/admin/catalog/products`, {
    headers,
    data: {
      slug: `artigo-${suffix}`,
      name: `Artigo ${suffix}`,
      type: 'peptide',
      categoryId: productCategoryId,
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
  expect(product.status(), await product.text()).toBe(201);
  const { id: productId } = await product.json() as { id: string };
  expect((await request.post(`${api}/v1/admin/catalog/products/${productId}/publish`, { headers, data: {} })).status()).toBe(200);

  // FR-009: the published product opens the guide; the article is not there yet. The guide
  // without any published item is proven by the empty-catalog suite.
  expect((await page.goto(`${ptSite(site, '/guia')}`))?.status()).toBe(200);
  await expect(page.getByRole('heading', { name: `Como reconstituir ${suffix}` })).toHaveCount(0);
  expect(await sitemapXml(page)).not.toContain(`/guia/como-reconstituir-${suffix}</loc>`);

  const articleId = await saveAndPublish(request, headers, 'article', {
    slug: `como-reconstituir-${suffix}`,
    fields: {
      categoryId,
      titlePt: `Como reconstituir ${suffix}`,
      titleEn: `How to reconstitute ${suffix}`,
      summaryPt: 'Passo a passo do preparo.',
      summaryEn: 'The preparation step by step.',
      bodyPt: 'Primeiro parágrafo do preparo.\n\nSegundo parágrafo do preparo.',
      bodyEn: 'First preparation paragraph.\n\nSecond preparation paragraph.',
      articleDate: '2026-12-14',
      relatedProducts: [productId],
      relatedTerms: [],
    },
  });
  try {
    await page.goto(`${ptSite(site, '/guia')}`);
    await expect(page.getByRole('heading', { name: `Como reconstituir ${suffix}` })).toBeVisible();
    await expect(page.locator('footer').getByRole('link', { name: 'Guia', exact: true })).toBeVisible();
    const xml = await sitemapXml(page);
    expect(xml).toContain('/pt/guide</loc>');
    expect(xml).toContain(`/pt/guide/como-reconstituir-${suffix}</loc>`);

    // AC-009.1: the article opens with its body and the related product link.
    await page.getByRole('link', { name: `Como reconstituir ${suffix}` }).click();
    await expect(page).toHaveURL(new RegExp(`${ptSite(site, `/guia/como-reconstituir-${suffix}`).replace(site, '')}$`, 'u'));
    await expect(page.locator('article')).toContainText('Primeiro parágrafo do preparo.');
    await expect(page.locator('article')).toContainText('Segundo parágrafo do preparo.');
    await expect(page.getByRole('navigation', { name: 'Fichas relacionadas' }).getByRole('link', { name: `Artigo ${suffix}` }))
      .toHaveAttribute('href', ptPublicPath(`/peptideos/artigo-${suffix}`));
  } finally {
    await withdraw(request, headers, 'article', articleId);
  }
  await page.goto(`${ptSite(site, '/guia')}`);
  await expect(page.getByRole('heading', { name: `Como reconstituir ${suffix}` })).toHaveCount(0);
  expect((await page.goto(`${ptSite(site, '/guia')}/como-reconstituir-${suffix}`))?.status()).toBe(404);
});

test('XNU-154 the news feed appears when published and leaves when withdrawn (FR-002, AC-012.1)', async ({ page, request }) => {
  test.setTimeout(180_000);
  const suffix = randomUUID().slice(0, 6);
  const { headers } = await editorToken(request);

  expect((await page.goto(`${ptSite(site, '/noticias')}`))?.status()).toBe(404);
  await page.goto(`${ptSite(site, '/glossario')}`);
  await expect(page.locator('footer').getByRole('link', { name: 'Notícias' })).toHaveCount(0);
  expect(await sitemapXml(page)).not.toContain('/pt/news</loc>');

  const newsId = await saveAndPublish(request, headers, 'news', {
    slug: `nova-regra-${suffix}`,
    fields: {
      titlePt: `Nova regra ${suffix}`,
      titleEn: `New rule ${suffix}`,
      summaryPt: 'Resumo da notícia.',
      summaryEn: 'News summary.',
      source: 'Agência',
      destination: 'https://example.com/regra',
      newsDate: '2026-12-12',
      scheduledAt: null,
    },
  });
  try {
    await page.goto(`${ptSite(site, '/noticias')}`);
    const item = page.locator('main li', { hasText: `Nova regra ${suffix}` });
    await expect(item).toBeVisible();
    await expect(item).toContainText('12/12/2026');
    await expect(item).toContainText('Agência');
    await expect(item).toContainText('Resumo da notícia.');
    await expect(item.getByRole('link', { name: 'Ler na fonte' })).toHaveAttribute('href', 'https://example.com/regra');
    await expect(page.locator('footer').getByRole('link', { name: 'Notícias' })).toHaveAttribute('href', ptPublicPath('/noticias'));
    expect(await sitemapXml(page)).toContain('/pt/news</loc>');
  } finally {
    await withdraw(request, headers, 'news', newsId);
  }
  expect((await page.goto(`${ptSite(site, '/noticias')}`))?.status()).toBe(404);
});

test('XNU-154 the catalog page shows the curated pairs of the selected category (FR-008)', async ({ page, request }) => {
  test.setTimeout(240_000);
  const suffix = randomUUID().slice(0, 6);
  const { headers } = await editorToken(request);
  const category = await request.post(`${api}/v1/admin/content/categories/product`, {
    headers,
    data: {
      slug: `pares-${suffix}`, namePt: `Pares ${suffix}`, nameEn: `Pairs ${suffix}`, color: null,
    },
  });
  const { id: categoryId } = await category.json() as { id: string };
  const products = await [0, 1].reduce(async (previous, index) => {
    const done = await previous;
    const created = await request.post(`${api}/v1/admin/catalog/products`, {
      headers,
      data: {
        slug: `par-${suffix}-${index}`,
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
    const url = `${api}/v1/admin/catalog/products/${id}/publish`;
    const published = await request.post(url, { headers, data: {} });
    expect(published.status()).toBe(200);
    return [...done, id];
  }, Promise.resolve([] as string[]));
  const added = await request.post(`${api}/v1/admin/comparison-pairs/${categoryId}`, {
    headers,
    data: { products: [products[0], products[1]] },
  });
  expect(added.status(), await added.text()).toBe(201);

  await page.goto(`${ptSite(site, '/peptideos')}?categoria=pares-${suffix}`);
  const suggestions = page.getByTestId('suggested-pairs');
  await expect(suggestions).toBeVisible();
  const pair = suggestions.getByRole('link');
  await expect(pair).toContainText(`Par ${suffix} 0`);
  await expect(pair).toContainText(`Par ${suffix} 1`);
  // 032/FR-004: the complete link uses the canonical comparison path before navigation.
  await expect(pair).toHaveAttribute('href', new RegExp(`^/pt/peptides/compare/par-${suffix}-(0-vs-par-${suffix}-1|1-vs-par-${suffix}-0)$`, 'u'));
  await pair.click();
  // The compare page compiles on demand under next dev; the client navigation commits the
  // address only once its payload arrives, which can outlast the default assertion wait.
  await expect(page).toHaveURL(
    new RegExp(`/pt/peptides/compare/par-${suffix}-(0-vs-par-${suffix}-1|1-vs-par-${suffix}-0)$`, 'u'),
    { timeout: 60_000 },
  );
  await expect(page.locator('[data-design="public-compare"]')).toBeVisible({ timeout: 60_000 });
});
