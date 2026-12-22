import { randomUUID } from 'node:crypto';
import {
  expect, test, type APIRequestContext, type Page,
} from '@playwright/test';
import type { ProductInput } from '@x-nurse/contracts';
import { origins } from './origins';
import { createOperator, operatorPassword, operatorSession } from './support';
import { db, resetAttempts } from './training-support';

const { api, backoffice, site } = origins;
const FR021_NOTICE = 'Conteúdo informativo. Não é recomendação de uso nem substitui uma avaliação profissional.';

const recommendation = (citationId: string | null) => ({
  textPt: 'O estudo relata menor tempo até o sono.',
  textEn: 'The study reports a shorter time to sleep.',
  populationPt: 'Adultos em um ensaio.',
  populationEn: 'Adults in one trial.',
  evidenceKindPt: 'Ensaio clínico.',
  evidenceKindEn: 'Clinical trial.',
  citationId,
});

async function headers(request: APIRequestContext) {
  return { 'content-type': 'application/json', ...await operatorSession(request, 'catalog editor') };
}

test.beforeEach(async () => {
  const database = new URL(process.env.MIGRATION_DATABASE_URL ?? 'postgres://invalid.invalid/').pathname;
  expect(!!process.env.CI || /^\/xnurse_e2e_\d+$/u.test(database), 'Use bun run e2e; recommendation checks refuse the shared development database.').toBe(true);
  const client = await db();
  try {
    await resetAttempts(client);
  } finally {
    await client.end();
  }
});

test('005/AC-026.1 AC-026.2 AC-026.3 AC-026.4 AC-026.5 AC-026.6 a recommendation shows its publication and does not fill a calculator', async ({ page, request }) => {
  test.setTimeout(180_000);
  const suffix = randomUUID().slice(0, 8);
  const auth = await headers(request);
  const category = await request.post(`${api}/v1/admin/catalog/categories`, {
    headers: auth,
    data: {
      slug: `rec-${suffix}`, namePt: `Recomendações ${suffix}`, nameEn: `Recommendations ${suffix}`, color: null,
    },
  });
  expect(category.status(), await category.text()).toBe(201);
  const { id: categoryId } = await category.json() as { id: string };
  const input: ProductInput = {
    slug: `recomendacao-${suffix}`,
    name: `Produto de recomendação ${suffix}`,
    type: 'peptide',
    categoryId,
    facts: {
      evidenceGrade: 'B',
      safetyGrade: 'C',
      regulatoryStatus: 'Informação de teste',
      halfLife: '4 horas',
      vialSize: '10 mg',
      commonDose: '250 mcg',
      primaryRoute: 'Via de teste',
      storageTemperature: '2–8 °C',
      needsRefrigeration: true,
      sealedShelfDays: null,
      reconstitutedShelfDays: null,
    },
    texts: { summary: { pt: 'Resumo de teste.', en: 'Test summary.' } },
  };
  const created = await request.post(`${api}/v1/admin/catalog/products`, { headers: auth, data: input });
  expect(created.status(), await created.text()).toBe(201);
  const { id: productId } = await created.json() as { id: string };

  const paperTitle = `Publicação de recomendação ${suffix}`;
  const recorded = await request.post(`${api}/v1/admin/products/${productId}/citations`, {
    headers: auth,
    data: {
      citations: [{
        chemicalKey: `REC-${suffix}`,
        citationClass: 'publication',
        title: paperTitle,
        year: 2026,
        journal: 'Periódico de teste',
        publicId: `10.0000/rec-${suffix}`,
        fact: 'O estudo relata menor tempo até o sono.',
        pubchemCid: null,
      }],
    },
  });
  expect(recorded.status(), await recorded.text()).toBe(200);

  const unlinked = await request.post(`${api}/v1/admin/products/${productId}/recommendations`, {
    headers: auth,
    data: recommendation(null),
  });
  expect(unlinked.status(), await unlinked.text()).toBe(201);
  const { id: unlinkedId } = await unlinked.json() as { id: string };
  const refused = await request.post(`${api}/v1/admin/catalog/products/${productId}/publish`, {
    headers: auth, data: {},
  });
  expect(refused.status(), await refused.text()).toBe(422);
  expect(await refused.json()).toEqual({
    code: 'translation_missing', fields: ['recommendation.publication'],
  });

  const listed = await request.get(`${api}/v1/admin/products/${productId}/recommendations`, { headers: auth });
  expect(listed.status(), await listed.text()).toBe(200);
  const body = await listed.json() as { citations: { id: string; title: string }[] };
  const citationId = body.citations.find((row) => row.title === paperTitle)?.id;
  expect(citationId).toBeTruthy();
  const linked = await request.post(`${api}/v1/admin/products/${productId}/recommendations`, {
    headers: auth,
    data: recommendation(citationId ?? null),
  });
  expect(linked.status(), await linked.text()).toBe(201);

  // The first recommendation is still unlinked. Linking a second one does not lift the refusal.
  const stillRefused = await request.post(`${api}/v1/admin/catalog/products/${productId}/publish`, {
    headers: auth, data: {},
  });
  expect(stillRefused.status()).toBe(422);

  const removed = await request.delete(
    `${api}/v1/admin/products/${productId}/recommendations/${unlinkedId}`,
    { headers: auth },
  );
  expect(removed.status(), await removed.text()).toBe(204);
  expect((await request.post(`${api}/v1/admin/catalog/products/${productId}/publish`, {
    headers: auth, data: {},
  })).status()).toBe(200);

  await page.goto(`${site}/calculadoras`);
  const vial = await page.getByLabel('Frasco (mg)').inputValue();
  const water = await page.getByLabel('Água (ml)').inputValue();
  const dose = await page.getByLabel('Dose (mcg)').inputValue();

  const guideCategory = await request.post(`${api}/v1/admin/content/categories/guide`, {
    headers: auth,
    data: {
      slug: `guia-rec-${suffix}`, namePt: `Guia ${suffix}`, nameEn: `Guide ${suffix}`, color: null,
    },
  });
  expect(guideCategory.status(), await guideCategory.text()).toBe(201);
  const { id: guideCategoryId } = await guideCategory.json() as { id: string };
  const article = await request.post(`${api}/v1/admin/editorial/article`, {
    headers: auth,
    data: {
      slug: `artigo-recomendacao-${suffix}`,
      fields: {
        categoryId: guideCategoryId,
        titlePt: `Artigo de recomendação ${suffix}`,
        titleEn: `Recommendation article ${suffix}`,
        summaryPt: 'Resumo do artigo.',
        summaryEn: 'Article summary.',
        bodyPt: 'Corpo do artigo.',
        bodyEn: 'Article body.',
        articleDate: '2026-12-20',
        relatedProducts: [productId],
        relatedTerms: [],
      },
    },
  });
  expect(article.status(), await article.text()).toBe(201);
  const { id: articleId } = await article.json() as { id: string };
  const articleUnlinked = await request.post(
    `${api}/v1/admin/editorial/article/${articleId}/recommendations`,
    { headers: auth, data: recommendation(null) },
  );
  expect(articleUnlinked.status(), await articleUnlinked.text()).toBe(201);
  const { id: articleUnlinkedId } = await articleUnlinked.json() as { id: string };
  const articleRefused = await request.post(
    `${api}/v1/admin/editorial/article/${articleId}/publish`,
    { headers: auth, data: {} },
  );
  expect(articleRefused.status(), await articleRefused.text()).toBe(422);
  expect(await articleRefused.json()).toEqual({
    code: 'translation_missing', fields: ['recommendation.publication'],
  });

  // A second product with only a linked recommendation can publish and be read.
  const publishedInput = { ...input, slug: `recomendacao-ligada-${suffix}`, name: `Produto ligado ${suffix}` };
  const publishedCreated = await request.post(`${api}/v1/admin/catalog/products`, {
    headers: auth, data: publishedInput,
  });
  expect(publishedCreated.status(), await publishedCreated.text()).toBe(201);
  const { id: linkedProductId } = await publishedCreated.json() as { id: string };
  expect((await request.post(`${api}/v1/admin/products/${linkedProductId}/citations`, {
    headers: auth,
    data: {
      citations: [{
        chemicalKey: `REC-L-${suffix}`,
        citationClass: 'publication',
        title: paperTitle,
        year: 2026,
        journal: 'Periódico de teste',
        publicId: `10.0000/rec-${suffix}`,
        fact: 'O estudo relata menor tempo até o sono.',
        pubchemCid: null,
      }],
    },
  })).status()).toBe(200);
  const linkedList = await request.get(
    `${api}/v1/admin/products/${linkedProductId}/recommendations`,
    { headers: auth },
  );
  const linkedCitations = await linkedList.json() as { citations: { id: string }[] };
  const linkedCitationId = linkedCitations.citations[0]?.id;
  expect(linkedCitationId).toBeTruthy();
  expect((await request.post(`${api}/v1/admin/products/${linkedProductId}/recommendations`, {
    headers: auth, data: recommendation(linkedCitationId ?? null),
  })).status()).toBe(201);
  expect((await request.post(`${api}/v1/admin/catalog/products/${linkedProductId}/publish`, {
    headers: auth, data: {},
  })).status()).toBe(200);

  await page.goto(`${site}/peptideos/recomendacao-ligada-${suffix}`);
  const section = page.getByTestId('guide-recommendations');
  await expect(section).toContainText('The study reports a shorter time to sleep.');
  await expect(section).toContainText('Adults in one trial.');
  await expect(section).toContainText('Clinical trial.');
  await expect(section).not.toContainText('O estudo relata menor tempo até o sono.');
  await expect(section).toContainText(paperTitle);
  await expect(section).toContainText('Periódico de teste');
  await expect(section).toContainText('2026');
  await expect(section).toContainText(`10.0000/rec-${suffix}`);
  await expect(section).not.toContainText('Você deve');
  // AC-026.2: the recommendation names the publication and no commercial source.
  await expect(section).not.toContainText('PubChem');
  await expect(section).not.toContainText('Comunidade');
  await expect(section.getByRole('link', { name: 'Open publication' }))
    .toHaveAttribute('href', `https://doi.org/10.0000/rec-${suffix}`);
  await expect(page.getByText(FR021_NOTICE)).toHaveCount(0);

  const linkedArticle = await request.post(`${api}/v1/admin/editorial/article/${articleId}/recommendations`, {
    headers: auth, data: recommendation(citationId ?? null),
  });
  expect(linkedArticle.status(), await linkedArticle.text()).toBe(201);
  // The article still holds the unlinked recommendation, so publish stays refused.
  expect((await request.post(`${api}/v1/admin/editorial/article/${articleId}/publish`, {
    headers: auth, data: {},
  })).status()).toBe(422);
  expect((await request.delete(
    `${api}/v1/admin/editorial/article/${articleId}/recommendations/${articleUnlinkedId}`,
    { headers: auth },
  )).status()).toBe(204);
  expect((await request.post(`${api}/v1/admin/editorial/article/${articleId}/publish`, {
    headers: auth, data: {},
  })).status()).toBe(200);

  const shownArticle = await request.post(`${api}/v1/admin/editorial/article`, {
    headers: auth,
    data: {
      slug: `artigo-ligado-${suffix}`,
      fields: {
        categoryId: guideCategoryId,
        titlePt: `Artigo ligado ${suffix}`,
        titleEn: `Linked article ${suffix}`,
        summaryPt: 'Resumo do artigo.',
        summaryEn: 'Article summary.',
        bodyPt: 'Corpo do artigo.',
        bodyEn: 'Article body.',
        articleDate: '2026-12-20',
        relatedProducts: [linkedProductId],
        relatedTerms: [],
      },
    },
  });
  expect(shownArticle.status(), await shownArticle.text()).toBe(201);
  const { id: shownArticleId } = await shownArticle.json() as { id: string };
  const shownList = await request.get(
    `${api}/v1/admin/editorial/article/${shownArticleId}/recommendations`,
    { headers: auth },
  );
  const shownCitations = await shownList.json() as { citations: { id: string }[] };
  expect((await request.post(
    `${api}/v1/admin/editorial/article/${shownArticleId}/recommendations`,
    { headers: auth, data: recommendation(shownCitations.citations[0]?.id ?? null) },
  )).status()).toBe(201);
  expect((await request.post(`${api}/v1/admin/editorial/article/${shownArticleId}/publish`, {
    headers: auth, data: {},
  })).status()).toBe(200);

  await page.goto(`${site}/guia/artigo-ligado-${suffix}`);
  const articleSection = page.getByTestId('guide-recommendations');
  await expect(articleSection).toContainText(paperTitle);
  await expect(articleSection).toContainText('Adults in one trial.');
  await expect(articleSection).toContainText('Clinical trial.');
  await expect(articleSection).not.toContainText('PubChem');
  await expect(articleSection).not.toContainText('Comunidade');
  await expect(page.getByText(FR021_NOTICE)).toHaveCount(0);

  await page.goto(`${site}/calculadoras`);
  await expect(page.getByLabel('Frasco (mg)')).toHaveValue(vial);
  await expect(page.getByLabel('Água (ml)')).toHaveValue(water);
  await expect(page.getByLabel('Dose (mcg)')).toHaveValue(dose);

  await request.post(`${api}/v1/admin/catalog/products/${productId}/archive`, {
    headers: auth, data: {},
  });
  await request.post(`${api}/v1/admin/catalog/products/${linkedProductId}/archive`, {
    headers: auth, data: {},
  });
  await request.post(`${api}/v1/admin/editorial/article/${articleId}/withdraw`, {
    headers: auth, data: {},
  });
  await request.post(`${api}/v1/admin/editorial/article/${shownArticleId}/withdraw`, {
    headers: auth, data: {},
  });
});

async function fillRecommendation(page: Page, citationTitle: string | null) {
  await page.getByLabel('Texto (PT)').fill('O estudo relata menor tempo até o sono.');
  await page.getByLabel('Texto (EN)').fill('The study reports a shorter time to sleep.');
  await page.getByLabel('População estudada (PT)').fill('Adultos em um ensaio.');
  await page.getByLabel('População estudada (EN)').fill('Adults in one trial.');
  await page.getByLabel('Tipo de evidência (PT)').fill('Ensaio clínico.');
  await page.getByLabel('Tipo de evidência (EN)').fill('Clinical trial.');
  if (citationTitle) {
    await page.getByLabel('Publicação').selectOption({ label: citationTitle });
  }
  await page.getByRole('button', { name: 'Salvar recomendação' }).click();
}

test('005/FR-026 the operator form saves, refuses, discards, and publishes a recommendation', async ({
  page, request,
}) => {
  test.setTimeout(180_000);
  const suffix = randomUUID().slice(0, 8);
  const auth = await headers(request);
  const category = await request.post(`${api}/v1/admin/catalog/categories`, {
    headers: auth,
    data: {
      slug: `rec-form-${suffix}`,
      namePt: `Formulário ${suffix}`,
      nameEn: `Form ${suffix}`,
      color: null,
    },
  });
  expect(category.status(), await category.text()).toBe(201);
  const { id: categoryId } = await category.json() as { id: string };
  const paperTitle = `Publicação do formulário ${suffix}`;
  const created = await request.post(`${api}/v1/admin/catalog/products`, {
    headers: auth,
    data: {
      slug: `recomendacao-form-${suffix}`,
      name: `Produto do formulário ${suffix}`,
      type: 'peptide',
      categoryId,
      facts: {
        evidenceGrade: 'B',
        safetyGrade: 'C',
        regulatoryStatus: 'Informação de teste',
        halfLife: '4 horas',
        vialSize: '10 mg',
        commonDose: '250 mcg',
        primaryRoute: 'Via de teste',
        storageTemperature: '2–8 °C',
        needsRefrigeration: true,
        sealedShelfDays: null,
        reconstitutedShelfDays: null,
      },
      texts: { summary: { pt: 'Resumo de teste.', en: 'Test summary.' } },
    },
  });
  expect(created.status(), await created.text()).toBe(201);
  const { id: productId } = await created.json() as { id: string };
  expect((await request.post(`${api}/v1/admin/products/${productId}/citations`, {
    headers: auth,
    data: {
      citations: [{
        chemicalKey: `REC-F-${suffix}`,
        citationClass: 'publication',
        title: paperTitle,
        year: 2026,
        journal: 'Periódico de teste',
        publicId: `10.0000/rec-form-${suffix}`,
        fact: 'O estudo relata menor tempo até o sono.',
        pubchemCid: null,
      }],
    },
  })).status()).toBe(200);

  await page.goto(`${backoffice}/entrar`);
  await page.getByLabel('E-mail').fill(createOperator('catalog editor'));
  await page.getByLabel('Senha').fill(operatorPassword);
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page).toHaveURL(/\/painel$/u);
  await page.getByRole('link', { name: 'Catálogo' }).first().click();
  await expect(page).toHaveURL(/\/catalogo$/u);
  await page.getByRole('link', { name: `Produto do formulário ${suffix}` }).click();
  await expect(page.getByRole('heading', { name: 'Recomendações clínicas' })).toBeVisible();

  await fillRecommendation(page, null);
  await expect(page.getByText('Sem publicação ligada')).toBeVisible();
  await expect(page.getByLabel('Texto (PT)')).toHaveValue('');

  await page.getByRole('button', { name: 'Publicar' }).click();
  await page.getByRole('button', { name: 'Publicar no site' }).click();
  await expect(page.getByRole('alert')).toHaveText(
    'Não publicado. Faltam: publicação da recomendação.',
  );

  await page.getByRole('button', { name: 'Remover recomendação' }).click();
  await expect(page.getByText('Sem publicação ligada')).toHaveCount(0);

  await fillRecommendation(page, paperTitle);
  await expect(page.getByText(`${paperTitle} · Periódico de teste`)).toBeVisible();
  await page.getByRole('button', { name: 'Publicar' }).click();
  await page.getByRole('button', { name: 'Publicar no site' }).click();
  await expect(page.getByTestId('product-status').first()).toHaveText('Publicado');

  await page.getByLabel('Texto (EN)').fill('A later draft stays unpublished.');
  await page.getByLabel('Texto (PT)').fill('Um rascunho posterior fica sem publicar.');
  await page.getByLabel('População estudada (PT)').fill('Adultos em um ensaio.');
  await page.getByLabel('População estudada (EN)').fill('Adults in one trial.');
  await page.getByLabel('Tipo de evidência (PT)').fill('Ensaio clínico.');
  await page.getByLabel('Tipo de evidência (EN)').fill('Clinical trial.');
  await page.getByLabel('Publicação').selectOption({ label: paperTitle });
  await page.getByRole('button', { name: 'Salvar recomendação' }).click();
  await expect(page.getByText('Um rascunho posterior fica sem publicar.')).toBeVisible();
  await page.getByTestId('language-switch').click();
  await expect(page.getByRole('heading', { name: 'Clinical recommendations' })).toBeVisible();
  await expect(page.getByText('The study reports a shorter time to sleep.')).toBeVisible();
  await expect(page.getByText('A later draft stays unpublished.')).toBeVisible();
  await expect(page.getByText('Um rascunho posterior fica sem publicar.')).toHaveCount(0);

  await page.goto(`${site}/peptideos/recomendacao-form-${suffix}`);
  const section = page.getByTestId('guide-recommendations');
  await expect(section).toContainText('The study reports a shorter time to sleep.');
  await expect(section).not.toContainText('A later draft stays unpublished.');

  await request.post(`${api}/v1/admin/catalog/products/${productId}/archive`, {
    headers: auth, data: {},
  });
});

test('XNU-263 a concurrent unlinked draft stays off the published recommendation set', async ({
  request,
}) => {
  test.setTimeout(180_000);
  const suffix = randomUUID().slice(0, 8);
  const auth = await headers(request);
  const category = await request.post(`${api}/v1/admin/catalog/categories`, {
    headers: auth,
    data: {
      slug: `rec-lock-${suffix}`,
      namePt: `Trava ${suffix}`,
      nameEn: `Lock ${suffix}`,
      color: null,
    },
  });
  expect(category.status(), await category.text()).toBe(201);
  const { id: categoryId } = await category.json() as { id: string };
  const paperTitle = `Publicação da trava ${suffix}`;
  const created = await request.post(`${api}/v1/admin/catalog/products`, {
    headers: auth,
    data: {
      slug: `recomendacao-trava-${suffix}`,
      name: `Produto da trava ${suffix}`,
      type: 'peptide',
      categoryId,
      facts: {
        evidenceGrade: 'B',
        safetyGrade: 'C',
        regulatoryStatus: 'Informação de teste',
        halfLife: '4 horas',
        vialSize: '10 mg',
        commonDose: '250 mcg',
        primaryRoute: 'Via de teste',
        storageTemperature: '2–8 °C',
        needsRefrigeration: true,
        sealedShelfDays: null,
        reconstitutedShelfDays: null,
      },
      texts: { summary: { pt: 'Resumo de teste.', en: 'Test summary.' } },
    },
  });
  expect(created.status(), await created.text()).toBe(201);
  const { id: productId } = await created.json() as { id: string };
  expect((await request.post(`${api}/v1/admin/products/${productId}/citations`, {
    headers: auth,
    data: {
      citations: [{
        chemicalKey: `REC-K-${suffix}`,
        citationClass: 'publication',
        title: paperTitle,
        year: 2026,
        journal: 'Periódico de teste',
        publicId: `10.0000/rec-lock-${suffix}`,
        fact: 'O estudo relata menor tempo até o sono.',
        pubchemCid: null,
      }],
    },
  })).status()).toBe(200);
  const listed = await request.get(`${api}/v1/admin/products/${productId}/recommendations`, {
    headers: auth,
  });
  const citations = await listed.json() as { citations: { id: string }[] };
  const citationId = citations.citations[0]?.id ?? null;
  expect((await request.post(`${api}/v1/admin/products/${productId}/recommendations`, {
    headers: auth, data: recommendation(citationId),
  })).status()).toBe(201);
  expect((await request.post(`${api}/v1/admin/catalog/products/${productId}/publish`, {
    headers: auth, data: {},
  })).status()).toBe(200);

  const guideCategory = await request.post(`${api}/v1/admin/content/categories/guide`, {
    headers: auth,
    data: {
      slug: `guia-trava-${suffix}`,
      namePt: `Guia trava ${suffix}`,
      nameEn: `Lock guide ${suffix}`,
      color: null,
    },
  });
  expect(guideCategory.status(), await guideCategory.text()).toBe(201);
  const { id: guideCategoryId } = await guideCategory.json() as { id: string };
  const article = await request.post(`${api}/v1/admin/editorial/article`, {
    headers: auth,
    data: {
      slug: `artigo-trava-${suffix}`,
      fields: {
        categoryId: guideCategoryId,
        titlePt: `Artigo da trava ${suffix}`,
        titleEn: `Lock article ${suffix}`,
        summaryPt: 'Resumo do artigo.',
        summaryEn: 'Article summary.',
        bodyPt: 'Corpo do artigo.',
        bodyEn: 'Article body.',
        articleDate: '2026-12-20',
        relatedProducts: [productId],
        relatedTerms: [],
      },
    },
  });
  expect(article.status(), await article.text()).toBe(201);
  const { id: articleId } = await article.json() as { id: string };
  const articleList = await request.get(
    `${api}/v1/admin/editorial/article/${articleId}/recommendations`,
    { headers: auth },
  );
  const articleCitations = await articleList.json() as { citations: { id: string }[] };
  expect((await request.post(
    `${api}/v1/admin/editorial/article/${articleId}/recommendations`,
    { headers: auth, data: recommendation(articleCitations.citations[0]?.id ?? null) },
  )).status()).toBe(201);
  expect((await request.post(`${api}/v1/admin/editorial/article/${articleId}/publish`, {
    headers: auth, data: {},
  })).status()).toBe(200);

  const client = await db();
  const pending = async (work: Promise<unknown>) => {
    let settled = false;
    work.then(() => {
      settled = true;
    }, () => {
      settled = true;
    });
    await new Promise((resolve) => {
      setTimeout(resolve, 400);
    });
    expect(settled).toBe(false);
  };
  const draft = {
    ...recommendation(null),
    textEn: 'Concurrent draft stays private.',
    textPt: 'Rascunho concorrente fica privado.',
  };
  try {
    await client.query('BEGIN');
    await client.query('SELECT id FROM products WHERE id = $1 FOR UPDATE', [productId]);
    const publishing = request.post(`${api}/v1/admin/catalog/products/${productId}/publish`, {
      headers: auth, data: {},
    });
    await pending(publishing);
    const saving = request.post(`${api}/v1/admin/products/${productId}/recommendations`, {
      headers: auth, data: draft,
    });
    await pending(saving);
    await client.query('COMMIT');
    const published = await publishing;
    expect((await saving).status()).toBe(201);
    expect([200, 422]).toContain(published.status());
    const shown = await request.get(`${api}/v1/public/products/${productId}/recommendations`);
    expect(shown.status()).toBe(200);
    const body = await shown.json() as { recommendations: { textEn: string }[] };
    expect(body.recommendations.map((row) => row.textEn)).toContain(
      'The study reports a shorter time to sleep.',
    );
    expect(body.recommendations.map((row) => row.textEn)).not.toContain(
      'Concurrent draft stays private.',
    );

    await client.query('BEGIN');
    await client.query('SELECT id FROM guide_articles WHERE id = $1 FOR UPDATE', [articleId]);
    const articlePublishing = request.post(
      `${api}/v1/admin/editorial/article/${articleId}/publish`,
      { headers: auth, data: {} },
    );
    await pending(articlePublishing);
    const articleSaving = request.post(
      `${api}/v1/admin/editorial/article/${articleId}/recommendations`,
      { headers: auth, data: draft },
    );
    await pending(articleSaving);
    await client.query('COMMIT');
    const articlePublished = await articlePublishing;
    expect((await articleSaving).status()).toBe(201);
    expect([200, 422]).toContain(articlePublished.status());
    const articleShown = await request.get(
      `${api}/v1/public/editorial/article/artigo-trava-${suffix}/recommendations`,
    );
    expect(articleShown.status()).toBe(200);
    const articleBody = await articleShown.json() as { recommendations: { textEn: string }[] };
    expect(articleBody.recommendations.map((row) => row.textEn)).toContain(
      'The study reports a shorter time to sleep.',
    );
    expect(articleBody.recommendations.map((row) => row.textEn)).not.toContain(
      'Concurrent draft stays private.',
    );
  } finally {
    await client.query('ROLLBACK').catch(() => undefined);
    await client.end();
  }

  await request.post(`${api}/v1/admin/catalog/products/${productId}/archive`, {
    headers: auth, data: {},
  });
  await request.post(`${api}/v1/admin/editorial/article/${articleId}/withdraw`, {
    headers: auth, data: {},
  });
});

test('XNU-263 a draft article slug keeps recommendations on the published URL', async ({
  page, request,
}) => {
  test.setTimeout(180_000);
  const suffix = randomUUID().slice(0, 8);
  const auth = await headers(request);
  const category = await request.post(`${api}/v1/admin/catalog/categories`, {
    headers: auth,
    data: {
      slug: `slug-rec-${suffix}`,
      namePt: `Slug ${suffix}`,
      nameEn: `Slug ${suffix}`,
      color: null,
    },
  });
  expect(category.status(), await category.text()).toBe(201);
  const { id: categoryId } = await category.json() as { id: string };
  const product = await request.post(`${api}/v1/admin/catalog/products`, {
    headers: auth,
    data: {
      slug: `slug-produto-${suffix}`,
      name: `Produto slug ${suffix}`,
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
        needsRefrigeration: true,
        sealedShelfDays: null,
        reconstitutedShelfDays: null,
      },
      texts: { summary: { pt: 'Resumo', en: 'Summary' } },
    },
  });
  expect(product.status(), await product.text()).toBe(201);
  const { id: productId } = await product.json() as { id: string };
  expect((await request.post(`${api}/v1/admin/products/${productId}/citations`, {
    headers: auth,
    data: {
      citations: [{
        chemicalKey: `SLUG-${suffix}`,
        citationClass: 'publication',
        title: `Estudo do slug ${suffix}`,
        year: 2026,
        journal: 'Periódico de teste',
        publicId: `10.0000/slug-${suffix}`,
        fact: 'O estudo relata menor tempo até o sono.',
        pubchemCid: null,
      }],
    },
  })).status()).toBe(200);
  expect((await request.post(`${api}/v1/admin/catalog/products/${productId}/publish`, {
    headers: auth, data: {},
  })).status()).toBe(200);
  const guideCategory = await request.post(`${api}/v1/admin/content/categories/guide`, {
    headers: auth,
    data: {
      slug: `guia-slug-${suffix}`,
      namePt: `Guia slug ${suffix}`,
      nameEn: `Slug guide ${suffix}`,
      color: null,
    },
  });
  expect(guideCategory.status(), await guideCategory.text()).toBe(201);
  const { id: guideCategoryId } = await guideCategory.json() as { id: string };
  const publishedSlug = `artigo-publicado-${suffix}`;
  const draftSlug = `artigo-rascunho-${suffix}`;
  const articleFields = {
    categoryId: guideCategoryId,
    titlePt: `Artigo publicado ${suffix}`,
    titleEn: `Published article ${suffix}`,
    summaryPt: 'Resumo do artigo.',
    summaryEn: 'Article summary.',
    bodyPt: 'Corpo do artigo.',
    bodyEn: 'Article body.',
    articleDate: '2026-12-20',
    relatedProducts: [productId],
    relatedTerms: [],
  };
  const article = await request.post(`${api}/v1/admin/editorial/article`, {
    headers: auth,
    data: { slug: publishedSlug, fields: articleFields },
  });
  expect(article.status(), await article.text()).toBe(201);
  const { id: articleId } = await article.json() as { id: string };
  const listed = await request.get(
    `${api}/v1/admin/editorial/article/${articleId}/recommendations`,
    { headers: auth },
  );
  const citations = await listed.json() as { citations: { id: string }[] };
  expect((await request.post(
    `${api}/v1/admin/editorial/article/${articleId}/recommendations`,
    { headers: auth, data: recommendation(citations.citations[0]?.id ?? null) },
  )).status()).toBe(201);
  expect((await request.post(`${api}/v1/admin/editorial/article/${articleId}/publish`, {
    headers: auth, data: {},
  })).status()).toBe(200);

  expect((await request.put(`${api}/v1/admin/editorial/article/${articleId}`, {
    headers: auth,
    data: { slug: draftSlug, fields: articleFields },
  })).status()).toBe(200);

  const published = await request.get(
    `${api}/v1/public/editorial/article/${publishedSlug}/recommendations`,
  );
  expect(published.status()).toBe(200);
  expect(((await published.json()) as { recommendations: unknown[] }).recommendations)
    .toHaveLength(1);
  const draft = await request.get(
    `${api}/v1/public/editorial/article/${draftSlug}/recommendations`,
  );
  expect(draft.status()).toBe(200);
  expect(((await draft.json()) as { recommendations: unknown[] }).recommendations).toEqual([]);

  await page.goto(`${site}/guia/${publishedSlug}`);
  await expect(page.getByRole('heading', { name: `Artigo publicado ${suffix}` })).toBeVisible();
  await expect(page.getByTestId('guide-recommendations')).toContainText(
    'The study reports a shorter time to sleep.',
  );

  expect((await request.post(`${api}/v1/admin/editorial/article/${articleId}/publish`, {
    headers: auth, data: {},
  })).status()).toBe(200);
  await page.goto(`${site}/guia/${draftSlug}`);
  await expect(page.getByTestId('guide-recommendations')).toContainText(
    'The study reports a shorter time to sleep.',
  );

  await request.post(`${api}/v1/admin/catalog/products/${productId}/archive`, {
    headers: auth, data: {},
  });
  await request.post(`${api}/v1/admin/editorial/article/${articleId}/withdraw`, {
    headers: auth, data: {},
  });
});
