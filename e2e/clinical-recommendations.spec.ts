import { randomUUID } from 'node:crypto';
import {
  expect, test, type APIRequestContext, type Page,
} from '@playwright/test';
import type { ProductInput } from '@x-nurse/contracts';
import confirmOfficeWrite from './office-write';
import { origins, ptSite } from './origins';
import { createOperator, operatorPassword, operatorSession } from './support';
import { db, jobSecret, resetAttempts } from './training-support';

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

  await page.goto(`${ptSite(site, '/calculadoras')}`);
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

  await page.goto(`${ptSite(site, '/peptideos')}/recomendacao-ligada-${suffix}`);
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
  await expect(section.getByRole('link', { name: 'Abrir publicação' }))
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

  await page.goto(`${ptSite(site, '/guia')}/artigo-ligado-${suffix}`);
  const articleSection = page.getByTestId('guide-recommendations');
  await expect(articleSection).toContainText(paperTitle);
  await expect(articleSection).toContainText('Adults in one trial.');
  await expect(articleSection).toContainText('Clinical trial.');
  await expect(articleSection).not.toContainText('PubChem');
  await expect(articleSection).not.toContainText('Comunidade');
  await expect(page.getByText(FR021_NOTICE)).toHaveCount(0);

  await page.goto(`${ptSite(site, '/calculadoras')}`);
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
  await confirmOfficeWrite(page);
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
  await page.getByRole('link', { name: 'Peptídeos' }).first().click();
  await expect(page).toHaveURL(/\/farmacologia\/peptideos$/u);
  await page.getByRole('searchbox', { name: 'Buscar neste catálogo' })
    .fill(`Produto do formulário ${suffix}`);
  await page.getByRole('link', { name: `Produto do formulário ${suffix}` }).click();
  await expect(page.getByRole('heading', { name: 'Recomendações clínicas' })).toBeVisible();

  await fillRecommendation(page, null);
  await expect(page.getByText('Sem publicação ligada')).toBeVisible();
  await expect(page.getByTestId('clinical-recommendations').getByText('Não publicada', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Texto (PT)')).toHaveValue('');

  await page.getByRole('button', { name: 'Publicar' }).click();
  await page.getByRole('button', { name: 'Publicar no site' }).click();
  await expect(page.getByRole('alert')).toHaveText(
    'Não publicado. Faltam: publicação da recomendação.',
  );

  await page.getByRole('button', { name: 'Remover recomendação' }).click();
  await confirmOfficeWrite(page, true);
  await expect(page.getByText('Sem publicação ligada')).toHaveCount(0);

  await fillRecommendation(page, paperTitle);
  await expect(page.getByTestId('clinical-recommendations')
    .getByText(`${paperTitle} · Periódico de teste`)).toBeVisible();
  await page.getByRole('button', { name: 'Publicar' }).click();
  await page.getByRole('button', { name: 'Publicar no site' }).click();
  await expect(page.getByTestId('product-status').first()).toHaveText('Publicado');

  await page.reload();
  await expect(page.getByTestId('clinical-recommendations').getByText('Publicada', { exact: true })).toBeVisible();
  await page.getByLabel('Texto (EN)').fill('A later draft stays unpublished.');
  await page.getByLabel('Texto (PT)').fill('Um rascunho posterior fica sem publicar.');
  await page.getByLabel('População estudada (PT)').fill('Adultos em um ensaio.');
  await page.getByLabel('População estudada (EN)').fill('Adults in one trial.');
  await page.getByLabel('Tipo de evidência (PT)').fill('Ensaio clínico.');
  await page.getByLabel('Tipo de evidência (EN)').fill('Clinical trial.');
  await page.getByLabel('Publicação').selectOption({ label: paperTitle });
  await page.getByRole('button', { name: 'Salvar recomendação' }).click();
  await confirmOfficeWrite(page);
  await expect(page.getByText('Um rascunho posterior fica sem publicar.')).toBeVisible();
  await page.getByTestId('language-switch').click();
  await expect(page.getByRole('heading', { name: 'Clinical recommendations' })).toBeVisible();
  await expect(page.getByText('The study reports a shorter time to sleep.')).toBeVisible();
  await expect(page.getByText('A later draft stays unpublished.')).toBeVisible();
  await expect(page.getByText('Um rascunho posterior fica sem publicar.')).toBeVisible();

  await page.goto(`${ptSite(site, '/peptideos')}/recomendacao-form-${suffix}`);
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

  await page.goto(`${ptSite(site, '/guia')}/${publishedSlug}`);
  await expect(page.getByRole('heading', { name: `Artigo publicado ${suffix}` })).toBeVisible();
  await expect(page.getByTestId('guide-recommendations')).toContainText(
    'The study reports a shorter time to sleep.',
  );

  expect((await request.post(`${api}/v1/admin/editorial/article/${articleId}/publish`, {
    headers: auth, data: {},
  })).status()).toBe(200);
  await page.goto(`${ptSite(site, '/guia')}/${draftSlug}`);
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

async function publishProductFromScreen(page: Page, request: APIRequestContext, version: number) {
  await page.getByRole('button', { name: 'Publicar' }).click();
  await page.getByRole('button', { name: 'Publicar no site' }).click();
  await expect(page.getByTestId('product-status').first()).toHaveText('Publicado');
  const confirmed = page.getByRole('status').filter({
    hasText: new RegExp(`Publicado como versão ${version}`, 'u'),
  });
  const pendingBanner = page.getByTestId('site-refresh-pending');
  await expect(confirmed.or(pendingBanner)).toBeVisible();
  if (await pendingBanner.isVisible()) {
    const sweep = await request.post(`${api}/v1/jobs/site-refresh`, {
      headers: { authorization: `Bearer ${jobSecret}` },
    });
    expect(sweep.status()).toBe(200);
  }
}

async function saveNamedRecommendation(
  page: Page,
  textPt: string,
  textEn: string,
  citationTitle: string,
) {
  const form = page.locator('form').filter({
    has: page.getByRole('button', { name: 'Salvar recomendação' }),
  });
  await form.getByLabel('Texto (PT)').fill(textPt);
  await form.getByLabel('Texto (EN)').fill(textEn);
  await form.getByLabel('População estudada (PT)').fill('Adultos em um ensaio.');
  await form.getByLabel('População estudada (EN)').fill('Adults in one trial.');
  await form.getByLabel('Tipo de evidência (PT)').fill('Ensaio clínico.');
  await form.getByLabel('Tipo de evidência (EN)').fill('Clinical trial.');
  await form.getByLabel('Publicação').selectOption({ label: citationTitle });
  await form.getByRole('button', { name: 'Salvar recomendação' }).click();
  await confirmOfficeWrite(page);
  await expect(page.getByText(textPt)).toBeVisible();
}

test('XNU-263 operator restore keeps the public recommendation set until republish', async ({
  page, request,
}) => {
  test.setTimeout(180_000);
  const suffix = randomUUID().slice(0, 8);
  const auth = await headers(request);
  const paperTitle = `Publicação da restauração ${suffix}`;
  const firstPt = `Primeira recomendação ${suffix}.`;
  const firstEn = `First recommendation ${suffix}.`;
  const secondPt = `Segunda recomendação ${suffix}.`;
  const secondEn = `Second recommendation ${suffix}.`;
  const category = await request.post(`${api}/v1/admin/catalog/categories`, {
    headers: auth,
    data: {
      slug: `rec-restore-${suffix}`,
      namePt: `Restauração ${suffix}`,
      nameEn: `Restore ${suffix}`,
      color: null,
    },
  });
  expect(category.status(), await category.text()).toBe(201);
  const { id: categoryId } = await category.json() as { id: string };
  const productSlug = `recomendacao-restore-${suffix}`;
  const created = await request.post(`${api}/v1/admin/catalog/products`, {
    headers: auth,
    data: {
      slug: productSlug,
      name: `Produto da restauração ${suffix}`,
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
        chemicalKey: `REC-R-${suffix}`,
        citationClass: 'publication',
        title: paperTitle,
        year: 2026,
        journal: 'Periódico de teste',
        publicId: `10.0000/rec-restore-${suffix}`,
        fact: firstPt,
        pubchemCid: null,
      }],
    },
  })).status()).toBe(200);

  const openOffice = async () => {
    await page.goto(`${backoffice}/entrar`);
    const leave = page.getByRole('button', { name: 'Sair' });
    const email = page.getByLabel('E-mail');
    await expect(leave.or(email)).toBeVisible();
    if (await leave.isVisible()) {
      await leave.click();
      await expect(email).toBeVisible();
    }
    await email.fill(createOperator('catalog editor'));
    await page.getByLabel('Senha').fill(operatorPassword);
    await page.getByRole('button', { name: 'Continuar' }).click();
    await expect(page).toHaveURL(/\/painel$/u);
  };
  const openProduct = async () => {
    await page.getByRole('link', { name: 'Peptídeos' }).first().click();
    await expect(page).toHaveURL(/\/farmacologia\/peptideos$/u);
    await page.getByRole('searchbox', { name: 'Buscar neste catálogo' })
      .fill(`Produto da restauração ${suffix}`);
    await page.getByRole('link', { name: `Produto da restauração ${suffix}` }).click();
    await expect(page.getByRole('heading', { name: 'Recomendações clínicas' })).toBeVisible();
  };
  await openOffice();
  await openProduct();
  await saveNamedRecommendation(page, firstPt, firstEn, paperTitle);
  await publishProductFromScreen(page, request, 1);
  await page.getByRole('button', { name: 'Remover recomendação' }).click();
  await confirmOfficeWrite(page, true);
  await expect(page.getByText(firstPt)).toHaveCount(0);
  await saveNamedRecommendation(page, secondPt, secondEn, paperTitle);
  await publishProductFromScreen(page, request, 2);

  await page.goto(`${ptSite(site, '/peptideos')}/${productSlug}`);
  await expect(page.getByTestId('guide-recommendations')).toContainText(secondEn);
  await expect(page.getByTestId('guide-recommendations')).not.toContainText(firstEn);

  await openOffice();
  await openProduct();
  await page.getByRole('tab', { name: 'Proveniência' }).click();
  await page.getByRole('button', { name: 'Restaurar versão 1' }).click();
  await expect(page.getByRole('dialog', { name: 'Restaurar esta versão?' })).toBeVisible();
  await page.getByRole('button', { name: 'Restaurar', exact: true }).click();
  await expect(page.getByTestId('product-status')).toHaveText('Rascunho');
  await page.getByRole('tab', { name: 'Identidade' }).click();
  await expect(page.getByText(firstPt)).toBeVisible();
  await expect(page.getByText(secondPt)).toHaveCount(0);
  const unpublished = await page.goto(`${ptSite(site, '/peptideos')}/${productSlug}`);
  expect(unpublished?.status()).toBe(404);
  const draftPublic = await request.get(`${api}/v1/public/products/${productId}/recommendations`);
  expect(draftPublic.status()).toBe(200);
  expect(((await draftPublic.json()) as { recommendations: { textEn: string }[] }).recommendations)
    .toEqual([]);

  await openOffice();
  await openProduct();
  await publishProductFromScreen(page, request, 3);
  await page.goto(`${ptSite(site, '/peptideos')}/${productSlug}`);
  await expect(page.getByTestId('guide-recommendations')).toContainText(firstEn);
  await expect(page.getByTestId('guide-recommendations')).not.toContainText(secondEn);
  await expect(page.getByTestId('guide-recommendations')).toContainText(paperTitle);

  const guideCategory = await request.post(`${api}/v1/admin/content/categories/guide`, {
    headers: auth,
    data: {
      slug: `guia-restore-${suffix}`,
      namePt: `Guia restauração ${suffix}`,
      nameEn: `Restore guide ${suffix}`,
      color: null,
    },
  });
  expect(guideCategory.status(), await guideCategory.text()).toBe(201);
  const { id: guideCategoryId } = await guideCategory.json() as { id: string };
  const articleSlug = `artigo-restore-${suffix}`;
  const article = await request.post(`${api}/v1/admin/editorial/article`, {
    headers: auth,
    data: {
      slug: articleSlug,
      fields: {
        categoryId: guideCategoryId,
        titlePt: `Artigo da restauração ${suffix}`,
        titleEn: `Restore article ${suffix}`,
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

  const openArticle = async () => {
    await page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Artigos' }).click();
    await page.getByTestId(`editorial-row-${articleSlug}`).click();
    await expect(page.getByTestId('editorial-editor').getByRole('heading', { name: 'Recomendações clínicas' }))
      .toBeVisible();
  };
  await openOffice();
  await openArticle();
  const editor = page.getByTestId('editorial-editor');
  await saveNamedRecommendation(page, firstPt, firstEn, paperTitle);
  await editor.getByRole('button', { name: 'Publicar' }).click();
  await page.getByRole('dialog', { name: 'Publicar no site?' })
    .getByRole('button', { name: 'Publicar' }).click();
  await expect(editor.getByTestId('editorial-history-list').getByRole('listitem')).toHaveCount(1);
  await page.getByRole('button', { name: 'Remover recomendação' }).click();
  await confirmOfficeWrite(page, true);
  await expect(page.getByText(firstPt)).toHaveCount(0);
  await saveNamedRecommendation(page, secondPt, secondEn, paperTitle);
  await editor.getByRole('button', { name: 'Publicar' }).click();
  await page.getByRole('dialog', { name: 'Publicar no site?' })
    .getByRole('button', { name: 'Publicar' }).click();
  await expect(editor.getByTestId('editorial-history-list').getByRole('listitem')).toHaveCount(2);

  await page.goto(`${ptSite(site, '/guia')}/${articleSlug}`);
  await expect(page.getByTestId('guide-recommendations')).toContainText(secondEn);
  await expect(page.getByTestId('guide-recommendations')).not.toContainText(firstEn);

  await openOffice();
  await openArticle();
  await editor.getByRole('button', { name: 'Restaurar v1' }).click();
  await page.getByRole('dialog', { name: 'Restaurar esta versão?' })
    .getByRole('button', { name: 'Restaurar' }).click();
  await expect(page.getByText(firstPt)).toBeVisible();
  await expect(page.getByText(secondPt)).toHaveCount(0);
  await page.goto(`${ptSite(site, '/guia')}/${articleSlug}`);
  await expect(page.getByTestId('guide-recommendations')).toContainText(secondEn);
  await expect(page.getByTestId('guide-recommendations')).not.toContainText(firstEn);
  const stillPublished = await request.get(
    `${api}/v1/public/editorial/article/${articleSlug}/recommendations`,
  );
  expect(stillPublished.status()).toBe(200);
  expect(((await stillPublished.json()) as { recommendations: { textEn: string }[] })
    .recommendations.map((row) => row.textEn)).toEqual([secondEn]);

  await openOffice();
  await openArticle();
  await editor.getByRole('button', { name: 'Publicar' }).click();
  await page.getByRole('dialog', { name: 'Publicar no site?' })
    .getByRole('button', { name: 'Publicar' }).click();
  await expect(editor.getByTestId('editorial-history-list').getByRole('listitem')).toHaveCount(3);
  await page.goto(`${ptSite(site, '/guia')}/${articleSlug}`);
  await expect(page.getByTestId('guide-recommendations')).toContainText(firstEn);
  await expect(page.getByTestId('guide-recommendations')).not.toContainText(secondEn);

  const client = await db();
  try {
    const versions = await client.query<{ version: number }>(
      `SELECT version FROM publications
       WHERE (kind = 'product' AND entry_id = $1) OR (kind = 'article' AND entry_id = $2)
       ORDER BY kind, version`,
      [productId, articleId],
    );
    expect(versions.rows.map((row) => row.version)).toEqual([1, 2, 3, 1, 2, 3]);
  } finally {
    await client.end();
  }

  await request.post(`${api}/v1/admin/catalog/products/${productId}/archive`, {
    headers: auth, data: {},
  });
  await request.post(`${api}/v1/admin/editorial/article/${articleId}/withdraw`, {
    headers: auth, data: {},
  });
});
