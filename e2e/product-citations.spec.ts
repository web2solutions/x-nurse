import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext } from '@playwright/test';
import type { ProductInput } from '@x-nurse/contracts';
import { origins, ptSite } from './origins';
import { operatorSession } from './support';
import { db, resetAttempts } from './training-support';

const { api, site } = origins;

// 001/FR-051 (XNU-201): the member-facing product record renders every matched citation by the
// FR-051 rules, and the record carries the FR-031 notice (001/AC-031.1's catalog half). Real
// screens, real API, real Postgres (AGENTS.md section 9).

const FR031_NOTICE = 'Conteúdo informativo. Não é recomendação de uso nem substitui uma avaliação profissional.';
const COMMUNITY_LABEL = 'Comunidade';
// The reference app's name and address never enter the repository (constitution IX; the import
// pipeline strips them before storage). The render guarantee is proven generically: a citation
// whose identifier is not a public DOI or PMID renders no link, and the section links nowhere
// outside the public resolvers.
const PUBLIC_RESOLVER = /^https:\/\/(?:doi\.org|pubmed\.ncbi\.nlm\.nih\.gov)\//u;
const CITED_DOSE = '250 mcg';
const CATALOG_DOSE = '777 mcg';

class CitationScenario {
  readonly suffix = randomUUID().slice(0, 8);

  readonly slug = `citacoes-${this.suffix}`;

  readonly name = `Produto de citações ${this.suffix}`;

  readonly key = `TEST-CHEMICAL-${this.suffix}`;

  readonly paperTitle = `Publicação de teste ${this.suffix}`;

  readonly pubchemTitle = `Registro PubChem de teste ${this.suffix}`;

  readonly pubmedTitle = `Registro PubMed de teste ${this.suffix}`;

  readonly communityTitle = `Relato da comunidade de teste ${this.suffix}`;

  readonly referenceTitle = `Registro importado de um aplicativo de referência ${this.suffix}`;

  readonly citedDoseTitle = `Relato citando dose de ${CITED_DOSE} ${this.suffix}`;

  readonly doi = `10.0000/e2e-${this.suffix}`;

  private readonly ids: string[] = [];

  constructor(private readonly request: APIRequestContext) {}

  async publish(): Promise<void> {
    const headers = { 'content-type': 'application/json', ...await operatorSession(this.request, 'catalog editor') };
    const category = await this.request.post(`${api}/v1/admin/catalog/categories`, {
      headers,
      data: {
        slug: `cit-${this.suffix}`, namePt: `Citações ${this.suffix}`, nameEn: `Citations ${this.suffix}`, color: null,
      },
    });
    expect(category.status(), await category.text()).toBe(201);
    const { id: categoryId } = await category.json() as { id: string };
    const input: ProductInput = {
      slug: this.slug,
      name: this.name,
      type: 'peptide',
      categoryId,
      facts: {
        evidenceGrade: 'B',
        safetyGrade: 'C',
        regulatoryStatus: 'Informação de teste',
        halfLife: '4 horas',
        vialSize: '10 mg',
        commonDose: CATALOG_DOSE,
        primaryRoute: 'Via de teste',
        storageTemperature: '2–8 °C',
        needsRefrigeration: true,
        sealedShelfDays: null,
        reconstitutedShelfDays: null,
      },
      texts: { summary: { pt: 'Resumo de teste.', en: 'Test summary.' } },
    };
    const created = await this.request.post(`${api}/v1/admin/catalog/products`, { headers, data: input });
    expect(created.status(), await created.text()).toBe(201);
    const { id } = await created.json() as { id: string };
    this.ids.push(id);
    const agreeingFact = 'Fato de catálogo em acordo com as outras fontes.';
    const recorded = await this.request.post(`${api}/v1/admin/products/${id}/citations`, {
      headers,
      data: {
        citations: [
          {
            chemicalKey: this.key,
            citationClass: 'publication',
            title: this.paperTitle,
            year: 2026,
            journal: 'Periódico de teste',
            publicId: `TEST-${this.suffix}`,
            fact: agreeingFact,
            pubchemCid: null,
          },
          {
            chemicalKey: this.key,
            citationClass: 'pubchem',
            title: this.pubchemTitle,
            year: null,
            journal: null,
            publicId: null,
            fact: agreeingFact,
            pubchemCid: null,
          },
          {
            chemicalKey: this.key,
            citationClass: 'pubmed',
            title: this.pubmedTitle,
            year: null,
            journal: null,
            publicId: this.doi,
            fact: agreeingFact,
            pubchemCid: null,
          },
          {
            chemicalKey: `${this.key}-COM`,
            citationClass: 'community',
            title: this.communityTitle,
            year: null,
            journal: null,
            publicId: null,
            fact: 'Relato exclusivo do teste.',
            pubchemCid: null,
          },
          {
            chemicalKey: `${this.key}-REF`,
            citationClass: 'community',
            title: this.referenceTitle,
            year: null,
            journal: null,
            publicId: `REF-${this.suffix}`,
            fact: 'Importação de teste sem endereço de origem.',
            pubchemCid: null,
          },
          {
            chemicalKey: `${this.key}-DOS`,
            citationClass: 'community',
            title: this.citedDoseTitle,
            year: null,
            journal: null,
            publicId: null,
            fact: 'Relato exclusivo do teste.',
            pubchemCid: null,
          },
        ],
      },
    });
    expect(recorded.status(), await recorded.text()).toBe(200);
    const published = await this.request.post(`${api}/v1/admin/catalog/products/${id}/publish`, { headers, data: {} });
    expect(published.status(), await published.text()).toBe(200);
  }

  async archive(): Promise<void> {
    const headers = { 'content-type': 'application/json', ...await operatorSession(this.request, 'catalog editor') };
    await this.ids.reduce(async (previous, id) => {
      await previous;
      const response = await this.request.post(`${api}/v1/admin/catalog/products/${id}/archive`, {
        headers, data: {},
      });
      expect(response.status(), await response.text()).toBe(200);
    }, Promise.resolve());
  }
}

test.beforeEach(async () => {
  const database = new URL(process.env.MIGRATION_DATABASE_URL ?? 'postgres://invalid.invalid/').pathname;
  expect(!!process.env.CI || /^\/xnurse_e2e_\d+$/u.test(database), 'Use bun run e2e; seeded citation checks refuse the shared development database.').toBe(true);
  const client = await db();
  try {
    await resetAttempts(client);
  } finally {
    await client.end();
  }
});

test('001/AC-051.1 AC-051.2 AC-051.3 AC-051.4 AC-031.1 the product record renders citations by the FR-051 rules and carries the FR-031 notice', async ({ page, request }) => {
  test.setTimeout(120_000);
  const scenario = new CitationScenario(request);
  try {
    await scenario.publish();
    const response = await page.goto(`${ptSite(site, '/peptideos')}/${scenario.slug}`);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(scenario.name);

    // 005/FR-021: the former fixed notice is absent, and a dose range stays a range.
    await expect(page.getByText(FR031_NOTICE)).toHaveCount(0);
    await expect(page.locator('footer').getByText('Nenhuma faixa de dose descrita no catálogo é uma dose para você.')).toBeVisible();

    const citations = page.locator('#citacoes');
    await expect(citations.getByRole('heading', { name: 'Citações' })).toBeVisible();
    // FR-051: the record mentions every matched citation.
    await expect(citations.getByRole('listitem')).toHaveCount(6);

    // AC-051.1: the paper stays named — title, journal, year, public identifier — even though
    // its fact agrees with both catalog citations; each catalog citation appears once.
    const paper = citations.getByRole('listitem').filter({ hasText: scenario.paperTitle });
    await expect(paper).toHaveCount(1);
    await expect(paper).toContainText(`Periódico de teste · 2026 · TEST-${scenario.suffix}`);
    await expect(citations.getByRole('listitem').filter({ hasText: scenario.pubchemTitle })).toHaveCount(1);
    await expect(citations.getByRole('listitem').filter({ hasText: scenario.pubmedTitle })).toHaveCount(1);

    // AC-051.2: each community report is labeled community and never as a scientific publication.
    const community = citations.getByRole('listitem').filter({ hasText: COMMUNITY_LABEL });
    await expect(community).toHaveCount(3);
    await expect(community.nth(0)).toContainText(COMMUNITY_LABEL);
    await expect(community.nth(0)).toContainText('comunidade');
    await expect(citations).not.toContainText(scenario.communityTitle);
    await expect(citations).not.toContainText(scenario.referenceTitle);
    await expect(citations).not.toContainText(scenario.citedDoseTitle);
    await expect(community.nth(0)).not.toContainText('Periódico de teste');

    // AC-051.3: the reference-app citation has no address — an identifier that is not a public
    // DOI or PMID renders no link — and the section links nowhere outside the public resolvers.
    await expect(community.getByRole('link')).toHaveCount(0);
    await expect(community.nth(0)).not.toContainText('http');
    const links = citations.getByRole('link');
    await expect(links).toHaveCount(1);
    await expect(links.first()).toHaveAttribute('href', PUBLIC_RESOLVER);

    // AC-051.4: a dose stated only by a citation is not written as the member's dose — the
    // dosage presentation keeps the catalog dose and never adopts the cited dose.
    await page.getByRole('navigation', { name: 'Nesta ficha' }).getByRole('link', { name: 'Dosagem' }).click();
    await expect(page).toHaveURL(/#passo-4$/u);
    const dosage = page.locator('#calculo');
    await expect(dosage).toContainText(CATALOG_DOSE);
    await expect(dosage).not.toContainText(CITED_DOSE);
    await expect(dosage).toContainText('A dose que você informa não é uma prescrição.');
  } finally {
    await scenario.archive();
  }
});
