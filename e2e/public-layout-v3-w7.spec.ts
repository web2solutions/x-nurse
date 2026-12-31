import { expect, test } from '@playwright/test';
import { origins, ptPublicPath, ptSite } from './origins';
import { publishProduct } from './support';
import { db } from './training-support';

const site = process.env.PUBLIC_VISUAL_SITE ?? origins.site;

// Public layout v3 W7: comparison (P1, C7), guides (P2, P3), glossary (P4) and the sitemap.
// XNU-154: the layout now reads the editorial flags on every page, so a cold next dev compile
// of the touched routes outlasts the default 30-second test budget.
test('the compare tray collects published products and opens the side-by-side page', async ({ page, request }) => {
  test.setTimeout(90_000);
  const first = await publishProduct(request, {
    sealedShelfDays: null, reconstitutedShelfDays: 28, halfLife: '2 hours', evidenceGrade: 'A',
  });
  const second = await publishProduct(request, {
    sealedShelfDays: null, reconstitutedShelfDays: 14, halfLife: '30 min', evidenceGrade: 'C',
  });
  try {
    const client = await db();
    try {
      await client.query(
        `UPDATE products SET category_id = (
           SELECT category_id FROM products WHERE slug = $1
         ) WHERE slug = $2`,
        [first.slug, second.slug],
      );
    } finally {
      await client.end();
    }
    await page.goto(`${ptSite(site, '/peptideos')}?categoria=cat-${first.slug.replace(/^e2e-/u, '')}`);
    const opening = page.locator('[data-board="desktop"]');
    const front = (name: string) => opening.getByRole('list', { name: 'Peptídeos', exact: true })
      .getByRole('button', { name: new RegExp(name, 'u') }).click();
    await front(first.name);
    await opening.getByRole('button', { name: `Comparar ${first.name}` }).click();
    await front(second.name);
    await opening.getByRole('button', { name: `Comparar ${second.name}` }).click();
    const tray = page.getByRole('complementary', { name: 'Comparação' });
    await expect(tray).toContainText('2/4');
    await tray.getByRole('link', { name: 'Comparar agora' }).click();
    await expect(page).toHaveURL(new RegExp(`/pt/peptides/compare/(${first.slug}-vs-${second.slug}|${second.slug}-vs-${first.slug})$`, 'u'));
    await expect(page.locator('[data-design="public-compare"]')).toBeVisible();
    const row = page.getByRole('row', { name: /Meia-vida/u });
    await expect(row).toContainText('2 hours');
    await expect(row).toContainText('30 min');
    await expect(page.getByRole('heading', { name: 'Meia-vida lado a lado' })).toBeVisible();
    await page.goBack();
    await page.getByRole('complementary', { name: 'Comparação' }).getByRole('button', { name: 'Limpar' }).click();
    await expect(page.getByRole('complementary', { name: 'Comparação' })).toHaveCount(0);
    await page.goto(`${ptSite(site, '/peptideos')}/comparar/${first.slug}-vs-nao-existe`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Comparação não encontrada');
  } finally {
    await first.archive();
    await second.archive();
  }
});

// 032/AC-006.1: preserve the required baseline title while strengthening guide metadata proof.
test('guide pages and the glossary replace their coming-soon links', async ({ page, request }) => {
  test.setTimeout(90_000);
  // XNU-154: the glossary reads the editorial API. The guide address follows the published
  // domains and articles (005/FR-009); the empty-catalog and domain-guides suites prove it.
  await page.goto(ptSite(site, '/'));
  const footer = page.locator('footer');
  await expect(footer.getByRole('link', { name: 'Glossário' })).toHaveAttribute('href', ptPublicPath('/glossario'));
  const readGuide = async (locale: 'en' | 'pt') => {
    const path = `/${locale}/guide/reconstitution`;
    const response = await page.goto(`${site}${path}`);
    expect(response?.status()).toBe(200);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', new RegExp(`${path}$`, 'u'));
    const other = locale === 'en' ? 'pt' : 'en';
    await expect(page.locator(`link[rel="alternate"][hreflang="${other}"]`))
      .toHaveAttribute('href', new RegExp(`/${other}/guide/reconstitution$`, 'u'));
  };
  await readGuide('en');
  await readGuide('pt');
  await page.getByRole('button', { name: 'Iniciar', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pausar' })).toBeVisible();
  await page.goto(`${ptSite(site, '/glossario')}`);
  await page.getByLabel('Buscar termo').fill('zzz');
  await expect(page.getByText(/Nenhum termo/u)).toBeVisible();
  const sitemap = await request.get(`${site}/sitemap.xml`);
  const xml = await sitemap.text();
  ['/guia/reconstituicao', '/glossario'].forEach((path) => expect(xml).toContain(`${ptPublicPath(path)}</loc>`));
});
