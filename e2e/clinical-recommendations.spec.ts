import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
import type { ProductInput } from '@x-nurse/contracts';
import { origins } from './origins';
import { operatorSession } from './support';
import { db, resetAttempts } from './training-support';

const { api, site } = origins;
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
  await expect(section).toContainText('O estudo relata menor tempo até o sono.');
  await expect(section).toContainText('Adultos em um ensaio.');
  await expect(section).toContainText('Ensaio clínico.');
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

  await page.goto(`${site}/guia/artigo-ligado-${suffix}`);
  const articleSection = page.getByTestId('guide-recommendations');
  await expect(articleSection).toContainText(paperTitle);
  await expect(articleSection).toContainText('Adultos em um ensaio.');
  await expect(articleSection).toContainText('Ensaio clínico.');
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
