import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
import type { ProductInput } from '@x-nurse/contracts';
import { origins, ptSite } from './origins';
import { createOperator, operatorPassword } from './support';
import {
  db, resetAttempts, seedExercise, seedProgram,
} from './training-support';
import { seedFood } from './nutrition-support';

const { api, site } = origins;

/** Test setup uses the real editor API and keeps every write in the isolated e2e database. */
class PublishedCatalogScenario {
  readonly suffix = randomUUID().slice(0, 8);

  readonly categorySlug = `visual-${this.suffix}`;

  readonly categoryName = `Visual ${this.suffix}`;

  readonly primarySlug = `visual-peptide-${this.suffix}`;

  readonly primaryName = `Peptídeo visual ${this.suffix}`;

  readonly citationTitle = `Publicação de teste ${this.suffix}`;

  readonly communityTitle = `Relato de teste ${this.suffix}`;

  readonly citationPublicId = `TEST-${this.suffix}`;

  readonly siblingSlug = `visual-sibling-${this.suffix}`;

  readonly supplementSlug = `visual-supplement-${this.suffix}`;

  readonly supplementName = `Suplemento visual ${this.suffix}`;

  readonly otherSlug = `visual-other-${this.suffix}`;

  readonly ids: string[] = [];

  #headers: Record<string, string> = {};

  constructor(private readonly request: APIRequestContext) {}

  async publish(): Promise<void> {
    const signedIn = await this.request.post(`${api}/v1/admin/auth/sign-in`, {
      data: { email: createOperator('catalog editor'), password: operatorPassword },
    });
    expect(signedIn.status(), await signedIn.text()).toBe(200);
    const { token } = await signedIn.json() as { token: string };
    this.#headers = { authorization: `Bearer ${token}` };
    const categoryId = await this.#category(this.categorySlug, this.categoryName);
    const otherCategory = await this.#category(`visual-other-${this.suffix}`, `Outra ${this.suffix}`);
    const primaryId = await this.#product(categoryId, this.primarySlug, this.primaryName, 'peptide', true);
    await this.#citations(primaryId);
    await this.#product(categoryId, this.siblingSlug, `Relacionado ${this.suffix}`, 'peptide', false);
    await this.#product(categoryId, this.supplementSlug, this.supplementName, 'supplement', false);
    await this.#product(otherCategory, this.otherSlug, `Outra categoria ${this.suffix}`, 'peptide', false);
  }

  async archive(): Promise<void> {
    await this.ids.reduce(async (previous, id) => {
      await previous;
      const response = await this.request.post(`${api}/v1/admin/catalog/products/${id}/archive`, {
        headers: this.#headers, data: {},
      });
      expect(response.status(), await response.text()).toBe(200);
    }, Promise.resolve());
  }

  async #category(slug: string, name: string): Promise<string> {
    const response = await this.request.post(`${api}/v1/admin/catalog/categories`, {
      headers: this.#headers,
      data: {
        slug, namePt: name, nameEn: name, color: '#60a5fa',
      },
    });
    expect(response.status(), await response.text()).toBe(201);
    return (await response.json() as { id: string }).id;
  }

  async #citations(productId: string): Promise<void> {
    const recorded = await this.request.post(`${api}/v1/admin/products/${productId}/citations`, {
      headers: this.#headers,
      data: {
        citations: [
          {
            chemicalKey: `TEST-CHEMICAL-${this.suffix}`,
            citationClass: 'publication',
            title: this.citationTitle,
            year: 2026,
            journal: 'Periódico de teste',
            publicId: this.citationPublicId,
            fact: 'Registro exclusivo do teste de integração; não é evidência clínica.',
            pubchemCid: null,
          },
          {
            chemicalKey: `TEST-CHEMICAL-${this.suffix}`,
            citationClass: 'community',
            title: this.communityTitle,
            year: null,
            journal: null,
            publicId: null,
            fact: 'Relato exclusivo do teste de integração.',
            pubchemCid: null,
          },
        ],
      },
    });
    expect(recorded.status(), await recorded.text()).toBe(200);
  }

  async #product(categoryId: string, slug: string, name: string, type: 'peptide' | 'supplement', detailed: boolean): Promise<string> {
    const input: ProductInput = {
      slug,
      name,
      type,
      categoryId,
      facts: {
        evidenceGrade: detailed ? 'B' : null,
        safetyGrade: detailed ? 'C' : null,
        regulatoryStatus: detailed ? 'Informação de teste' : null,
        halfLife: detailed ? '4 horas' : null,
        vialSize: detailed ? '10 mg' : null,
        commonDose: detailed ? '777 mcg' : null,
        primaryRoute: detailed ? 'Via de teste' : null,
        storageTemperature: detailed ? '2–8 °C' : null,
        needsRefrigeration: detailed,
        sealedShelfDays: null,
        reconstitutedShelfDays: null,
      },
      texts: {
        summary: { pt: `Resumo ${name}`, en: `Summary ${name}` },
        ...(detailed ? { description: { pt: 'Descrição completa publicada para revisão visual.', en: 'Published description for visual review.' } } : {}),
      },
    };
    const created = await this.request.post(`${api}/v1/admin/catalog/products`, { headers: this.#headers, data: input });
    expect(created.status(), await created.text()).toBe(201);
    const { id } = await created.json() as { id: string };
    this.ids.push(id);
    const published = await this.request.post(`${api}/v1/admin/catalog/products/${id}/publish`, { headers: this.#headers, data: {} });
    expect(published.status(), await published.text()).toBe(200);
    return id;
  }
}

test.beforeEach(async () => {
  const database = new URL(process.env.MIGRATION_DATABASE_URL ?? 'postgres://invalid.invalid/').pathname;
  expect(!!process.env.CI || /^\/xnurse_e2e_\d+$/u.test(database), 'Use bun run e2e; seeded public visual checks refuse the shared development database.').toBe(true);
  const client = await db();
  try {
    await resetAttempts(client);
    // The launch switch rests at off: every launch-dependent spec holds it through
    // withLaunchState and returns it to off, so an unlocked write here would only risk
    // interleaving into another worker's critical section.
  } finally {
    await client.end();
  }
});

test('009/AC-009.1, 005/AC-002.3: populated category graphics and product sections use published records', async ({ page, request }) => {
  test.setTimeout(120_000);
  const scenario = new PublishedCatalogScenario(request);
  try {
    await scenario.publish();
    const client = await db();
    try {
      const { rows } = await client.query<{ lifecycle: string }>('SELECT lifecycle FROM products WHERE id = ANY($1::uuid[])', [scenario.ids]);
      expect(rows).toHaveLength(4);
      rows.forEach((row) => expect(row.lifecycle).toBe('published'));
    } finally {
      await client.end();
    }

    const catalogResponse = await page.goto(`${ptSite(site, '/peptideos')}`);
    expect(catalogResponse?.status()).toBe(200);
    await page.getByText('Explore por categoria', { exact: false }).click();
    const category = page.locator('main details').getByRole('link').filter({ hasText: scenario.categoryName });
    await expect(category).toBeVisible();
    await expect(category).toContainText('2 itens');
    await expect(async () => {
      await category.click({ timeout: 1_000 });
      await expect(page).toHaveURL(new RegExp(`categoria=${scenario.categorySlug}`, 'u'), { timeout: 1_000 });
    }).toPass();
    await expect(page).toHaveURL(new RegExp(`categoria=${scenario.categorySlug}`, 'u'));
<<<<<<< HEAD
    const results = page.getByRole('region', { name: 'Resultados' });
    await expect(results.locator('a[href^="/pt/peptides/"]')).toHaveCount(2);
    await expect(results.locator(`a[href="/pt/peptides/${scenario.otherSlug}"]`)).toHaveCount(0);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: test.info().outputPath('catalog-published-desktop.png'), fullPage: true });
    await results.locator(`a[href="/pt/peptides/${scenario.primarySlug}"]`).click();
=======
    const opening = page.locator('[data-board="desktop"]');
    const rows = opening.getByRole('list', { name: 'Peptídeos', exact: true });
    await expect(rows.getByRole('listitem')).toHaveCount(2);
    await expect(rows.getByRole('button', { name: new RegExp(scenario.primaryName, 'u') })).toBeVisible();
    await expect(rows.getByRole('button', { name: new RegExp(`Relacionado ${scenario.suffix}`, 'u') })).toBeVisible();
    await expect(page.getByRole('button', { name: new RegExp(`Outra categoria ${scenario.suffix}`, 'u') })).toHaveCount(0);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: test.info().outputPath('catalog-published-desktop.png'), fullPage: true });
    await expect(async () => {
      await rows.getByRole('button', { name: new RegExp(scenario.primaryName, 'u') }).click({ timeout: 1_000 });
      await opening.getByRole('button', { name: 'Abrir', exact: true }).click({ timeout: 1_000 });
      await expect(page.getByTestId('peptide-board')).toHaveAttribute('data-focused', 'true', { timeout: 1_000 });
    }).toPass();
    await expect(async () => {
      const sheet = opening.getByRole('link', { name: 'Abrir ficha completa' });
      if (await sheet.isVisible().catch(() => false)) await sheet.click({ timeout: 2_000 });
      await expect(page).toHaveURL(`${site}/peptideos/${scenario.primarySlug}`, { timeout: 8_000 });
    }).toPass({ timeout: 90_000 });
>>>>>>> 33d3af89 (fix(005): keep leftover peptide e2e on the purpose list (XNU-448))
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(scenario.primaryName);
    await expect(page.getByTestId('product-summary')).toHaveText(`Resumo ${scenario.primaryName}`);
    await expect(page.getByText('777 mcg', { exact: true })).toBeVisible();
    // 001/FR-051, XNU-115: imported citations retain their metadata and community classification.
    const citations = page.locator('#citacoes');
    await expect(citations.getByRole('heading', { name: 'Citações' })).toBeVisible();
    await expect(citations.getByRole('listitem')).toHaveCount(2);
    const publication = citations.getByRole('listitem').filter({ hasText: scenario.citationTitle });
    await expect(publication).toContainText(`Periódico de teste · 2026 · ${scenario.citationPublicId}`);
    await expect(publication).not.toContainText('Relato da comunidade');
    const community = citations.getByRole('listitem').filter({ hasText: 'Comunidade' });
    await expect(community).toContainText('comunidade');
    await expect(community).not.toContainText(scenario.communityTitle);
    const sections = page.getByRole('navigation', { name: 'Nesta ficha' });
    const evidence = sections.getByRole('link', { name: 'Evidência e segurança' });
    await evidence.scrollIntoViewIfNeeded();
    await expect(evidence).toBeVisible();
    await sections.getByRole('link', { name: 'Dosagem' }).click();
    await expect(page).toHaveURL(/#passo-4$/u);
    // The route is not an injection, so the step cites the amount and does not invent a syringe.
    await expect(page.locator('#calculo')).toContainText('777 mcg');
    await expect(page.locator('#calculo')).toContainText('Não há volume de seringa para esta via.');
    await expect(page.getByText('A dose que você informa não é uma prescrição.')).toBeVisible();
    const inventoryHref = await page.getByRole('link', { name: 'Adicionar ao meu estoque' }).getAttribute('href');
    expect(new URL(inventoryHref!).origin).toBe(origins.web);
    expect(new URL(inventoryHref!).pathname).toBe('/estoque');
    expect(new URL(inventoryHref!).searchParams.get('adicionar')).toBe(scenario.primarySlug);
    await expect(page.locator(`#relacionados a[href="/pt/peptides/${scenario.siblingSlug}"]`)).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: test.info().outputPath('product-published-desktop.png'), fullPage: true });

    await page.goto(`${ptSite(site, '/suplementos')}/${scenario.supplementSlug}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(scenario.supplementName);
    await expect(page.getByRole('navigation', { name: 'Nesta ficha' }).getByRole('link', { name: 'Visão geral' })).toHaveCount(0);
    await expect(page.locator('#evidencia')).toHaveCount(0);
    await expect(page.locator('#calculo')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Ficha em preparação' })).toBeVisible();
    await expect(page.locator('#citacoes')).toContainText('Nenhuma citação foi trazida para este composto.');
    await expect(page.locator('#citacoes').getByRole('listitem')).toHaveCount(0);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${ptSite(site, '/peptideos')}/${scenario.primarySlug}`);
    const fitsViewport = await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    );
    expect(fitsViewport).toBe(true);
    await expect(page.getByRole('navigation', { name: 'Nesta ficha' })).toBeVisible();
    await page.screenshot({ path: test.info().outputPath('product-published-mobile.png'), fullPage: true });
  } finally {
    await scenario.archive();
  }
});

test('009/AC-007.2: populated public food and program graphics preserve zero, gaps and day contents', async ({ page }) => {
  const suffix = randomUUID().slice(0, 8);
  const exerciseName = `Visual exercise ${suffix}`;
  const client = await db();
  let foodId = '';
  let programId = '';
  try {
    foodId = await seedFood(client, {
      namePt: `Alimento visual ${suffix}`, nutrients: { calories: 100, protein: 0 }, confirmedFields: ['calories', 'protein'],
    });
    await seedExercise(client, { name: exerciseName, muscle: 'peito', confirmed: true });
    programId = await seedProgram(client, {
      title: `Programa visual ${suffix}`,
      days: [{
        label: 'Dia de revisão',
        lines: [{
          exerciseName, setCount: 3, repLow: 8, repHigh: 12,
        }],
      }],
    });
  } finally {
    await client.end();
  }

  await page.goto(`${ptSite(site, '/alimentos')}/${foodId}`);
  await expect(page.getByRole('heading', { name: 'Estado de revisão' })).toBeVisible();
  await expect(page.getByTestId('food-field-protein')).toContainText('0 g');
  await expect(page.getByTestId('food-field-fat')).toHaveCount(0);
  await page.goto(`${ptSite(site, '/exercicios')}/${encodeURIComponent(exerciseName.toLowerCase())}`);
  await expect(page.locator('[data-design="public-training"]')).toBeVisible();
  await page.goto(`${ptSite(site, '/programas')}/${programId}`);
  const day = page.locator('main details').first();
  await expect(day.locator('ul')).toContainText('3 séries de 8–12 repetições');
  await day.locator('summary').click();
  await expect(day.locator('ul')).not.toBeVisible();
  await day.locator('summary').click();
  await expect(day.locator('ul')).toContainText(exerciseName);
});
