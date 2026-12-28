import {
  expect, test, type APIRequestContext, type Page,
} from '@playwright/test';
import { origins, ptPublicPath, ptSite } from './origins';
import { publishProduct } from './support';

// Visual wave (audit 2026-12-06): honest navigation, legal pages, no duplicated disclaimer,
// designed empty states, and the electric-blue action hierarchy on the public site.

const { api, site } = origins;

type PublishedLegal = { kind: 'terms' | 'privacy'; version: number; bodyPt: string };

function isPublishedLegal(value: unknown): value is PublishedLegal {
  if (!value || typeof value !== 'object') return false;
  if (!('kind' in value) || !('version' in value) || !('bodyPt' in value)) return false;
  return (value.kind === 'terms' || value.kind === 'privacy')
    && typeof value.version === 'number'
    && typeof value.bodyPt === 'string';
}

function publishedDocuments(payload: unknown): PublishedLegal[] {
  expect(payload && typeof payload === 'object' && 'documents' in payload).toBe(true);
  if (!payload || typeof payload !== 'object' || !('documents' in payload) || !Array.isArray(payload.documents)) {
    return [];
  }
  return payload.documents.map((document) => {
    expect(isPublishedLegal(document)).toBe(true);
    if (!isPublishedLegal(document)) throw new Error('Public legal row is incomplete.');
    return document;
  });
}

/** 005/FR-015: a published legal version replaces the preliminary draft on the public page. */
async function expectLegalPage(
  page: Page,
  path: string,
  heading: string,
  draftLine: string,
  published: PublishedLegal | undefined,
) {
  await page.goto(ptSite(site, path));
  await expect(page.getByRole('heading', { name: heading })).toBeVisible();
  if (published) {
    const paragraph = published.bodyPt.split(/\n{2,}/u)[0];
    expect(paragraph, `${published.kind} body`).toBeTruthy();
    await expect(page.locator('main').getByText(`Versão ${published.version}`)).toBeVisible();
    await expect(page.locator('main').getByText(paragraph ?? '')).toBeVisible();
    return;
  }
  await expect(page.locator('main').getByText('Rascunho preliminar')).toBeVisible();
  await expect(page.locator('main').getByText(draftLine)).toBeVisible();
}

async function currentLegal(request: APIRequestContext) {
  const response = await request.get(`${api}/v1/public/legal`);
  expect(response.ok()).toBe(true);
  return publishedDocuments(await response.json());
}

test('every header and footer destination answers without the old 404 copy', async ({ page, request }) => {
  // The dev server compiles each route on first visit; the footer link tour needs room.
  test.setTimeout(120_000);
  // 005/FR-002, AC-002.4, 024/T-008 (XNU-308). A different worker may archive
  // the last product between reading a link and opening its catalog. Keep an
  // independently published entry in every conditional product list for the tour.
  const catalogs = [
    ['peptide', '/peptideos'], ['steroid', '/esteroides'],
    ['SARM', '/sarms'], ['supplement', '/suplementos'],
  ] as const;
  const owned: Awaited<ReturnType<typeof publishProduct>>[] = [];
  try {
    await test.step('Publish the four conditional product lists', async () => {
      await catalogs.reduce(async (previous, [type]) => {
        await previous;
        owned.push(await publishProduct(request, {
          sealedShelfDays: null, reconstitutedShelfDays: null,
        }, type));
      }, Promise.resolve());
    });
    await test.step('Load the home page and both navigation regions', async () => {
      const home = await page.goto(ptSite(site, '/'));
      expect(home?.status()).toBe(200);
      await expect(page.locator(`header nav[aria-label="Principal"] a[href="${ptPublicPath('/calculadoras')}"]`))
        .toBeVisible();
      await expect(page.locator(`footer a[href="${ptPublicPath('/privacidade')}"]`)).toBeVisible();
    });
    // The phone menu also leads to the customer app, which site-header.spec.ts covers (005/FR-035).
    const links = await test.step('Collect all header and footer destinations', async () => {
      const hrefs = await page.locator('header nav a[href^="/"], footer a[href^="/"]').evaluateAll(
        (anchors) => [...new Set(anchors.map((a) => a.getAttribute('href') ?? ''))].filter(Boolean),
      );
      expect(hrefs.length).toBeGreaterThan(3);
      expect(hrefs).toEqual(expect.arrayContaining(catalogs.map(([, path]) => ptPublicPath(path))));
      return hrefs;
    });
    await links.reduce(async (previous, href) => {
      await previous;
      const target = new URL(href, site);
      expect(target.origin).toBe(site);
      // Retain the real query for navigation. Only name a public route in the trace.
      const route = /^\/[a-z-]+(?:\/[a-z-]+)?$/u.test(target.pathname)
        ? target.pathname : 'public link';
      await test.step(`Open ${route}`, async () => {
        const response = await page.goto(target.href);
        expect(response?.status(), `${route} HTTP status`).toBeLessThan(400);
        await expect(page.getByText('fora da POC')).toHaveCount(0);
      });
    }, Promise.resolve());
  } finally {
    await Promise.all(owned.map((product) => product.archive()));
  }
});

// 005/FR-015: keep the baseline identity; a published version supersedes the draft.
test('terms and privacy exist as marked preliminary drafts', async ({ page, request }) => {
  const documents = await currentLegal(request);
  await expectLegalPage(
    page,
    '/termos',
    'Termos de uso',
    'Nenhuma faixa de dose descrita no catálogo é uma dose sugerida para você.',
    documents.find((document) => document.kind === 'terms'),
  );
  await expectLegalPage(
    page,
    '/privacidade',
    'Política de privacidade',
    'não usa cookies',
    documents.find((document) => document.kind === 'privacy'),
  );
});

test('coming-soon pages are designed and distinct from the 404', async ({ page, request }) => {
  // The coming-soon page offers the first catalog with a published item (005/FR-002).
  await publishProduct(request, { sealedShelfDays: null, reconstitutedShelfDays: null });
  await page.goto(`${ptSite(site, '/em-breve')}?de=guia`);
  await expect(page.getByRole('heading', { name: 'Guia está a caminho' })).toBeVisible();
  await expect(page.getByText('Erro 404')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Explorar peptídeos' })).toBeVisible();

  await page.goto(`${ptSite(site, '/')}/pagina-que-nao-existe`);
  await expect(page.getByRole('heading', { name: 'Página não encontrada' })).toBeVisible();
  await expect(page.getByText('fora da POC')).toHaveCount(0);
  await expect(page.locator('main').getByRole('search')).toBeVisible();
});

test('the health notice lives once in the footer and never duplicates in the page body', async ({ page, request }) => {
  await publishProduct(request, { sealedShelfDays: null, reconstitutedShelfDays: null });
  await ['/', '/calculadoras', '/peptideos'].reduce(async (previous, path) => {
    await previous;
    await page.goto(ptSite(site, path));
    await expect(page.locator('footer').getByText('Nenhuma faixa de dose descrita no catálogo é uma dose para você.')).toHaveCount(1);
  }, Promise.resolve());
  await page.goto(`${ptSite(site, '/calculadoras')}`);
  await expect(page.locator('main').getByText('não prescreve nem substitui orientação médica')).toHaveCount(0);
});

test('calculators ship the formerly pending tools as working local tools and drop POC jargon', async ({ page }) => {
  await page.goto(`${ptSite(site, '/calculadoras')}`);
  await expect(page.getByText('Fora da POC')).toHaveCount(0);
  // The three tools once badged "Em breve" now work; no placeholder remains.
  await expect(page.locator('main').getByText('Em breve')).toHaveCount(0);
  await page.getByLabel('Unidades aspiradas (U-100)').fill('20');
  await expect(page.locator('#blend')).toContainText('1.000 mcg');
  await page.getByLabel('Volume na seringa (mL)').fill('1');
  await expect(page.locator('#conversor')).toContainText('U-40');
  await expect(page.locator('#titulacao')).toContainText('Semana 1');
});

test('the hero never announces an empty shelf and the primary action is electric blue', async ({ page }) => {
  await page.goto(ptSite(site, '/'));
  await expect(page.getByText(/0 suplementos/u)).toHaveCount(0);
  const cta = page.getByRole('link', { name: 'Começar grátis' });
  await expect(cta).toBeVisible();
  await expect(cta).toHaveCSS('background-color', 'rgb(66, 101, 249)');
});

// An empty catalog is a 404 (005/FR-002, AC-002.4), proven in site-empty-catalog.spec.ts. A
// search that matches nothing in a published catalog is a designed state, not an error.
test('a search with no match is a designed state with a way back', async ({ page, request }) => {
  await publishProduct(request, { sealedShelfDays: null, reconstitutedShelfDays: null });
  await page.goto(`${ptSite(site, '/peptideos')}?q=zzz-sem-resultado`);
  await expect(page.getByText('Nada encontrado')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Limpar filtros' })).toBeVisible();
});

test('the product fact strip sizes to its facts with no stretched empty cell', async ({ page, request }) => {
  const scenarios: { product: Awaited<ReturnType<typeof publishProduct>>; count: number }[] = [];
  try {
    scenarios.push({
      product: await publishProduct(request, {
        sealedShelfDays: null, reconstitutedShelfDays: null, halfLife: '4 horas',
      }),
      count: 1,
    });
    scenarios.push({
      product: await publishProduct(request, {
        sealedShelfDays: null,
        reconstitutedShelfDays: null,
        halfLife: '4 horas',
        vialSize: '5 mg',
        primaryRoute: 'SC',
        storageTemperature: '2–8°C',
      }),
      count: 4,
    });
    await scenarios.reduce(async (previous, scenario) => {
      await previous;
      await page.goto(`${ptSite(site, '/peptideos')}?q=${encodeURIComponent(scenario.product.name)}`);
      await page.getByRole('link', { name: new RegExp(scenario.product.name, 'u') }).click();
      const strip = page.getByRole('list', { name: 'Fatos do registro' });
      await expect(strip).toBeVisible();
      await [390, 1024, 1440].reduce(async (priorWidth, width) => {
        await priorWidth;
        await page.setViewportSize({ width, height: 900 });
        const metrics = await strip.evaluate((list) => {
          const cells = [...list.children].map((cell) => {
            const rect = cell.getBoundingClientRect();
            return { text: cell.textContent?.trim() ?? '', width: rect.width };
          });
          return { cells, stripWidth: list.getBoundingClientRect().width };
        });
        expect(metrics.cells).toHaveLength(scenario.count);
        metrics.cells.forEach((cell) => {
          expect(cell.text.length).toBeGreaterThan(0);
          expect(cell.width).toBeGreaterThan(0);
          expect(cell.width).toBeLessThanOrEqual(metrics.stripWidth + 1);
        });
      }, Promise.resolve());
    }, Promise.resolve());
  } finally {
    await Promise.all(scenarios.map((scenario) => scenario.product.archive()));
  }
});
