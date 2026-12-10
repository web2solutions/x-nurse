import { expect, test } from '@playwright/test';
import { origins } from './origins';
import { publishProduct } from './support';

const site = process.env.PUBLIC_VISUAL_SITE ?? origins.site;

// Public layout v3 W7: comparison (P1, C7), guides (P2, P3), glossary (P4) and the sitemap.
test('the compare tray collects published products and opens the side-by-side page', async ({ page, request }) => {
  const first = await publishProduct(request, {
    sealedShelfDays: null, reconstitutedShelfDays: 28, halfLife: '2 hours', evidenceGrade: 'A',
  });
  const second = await publishProduct(request, {
    sealedShelfDays: null, reconstitutedShelfDays: 14, halfLife: '30 min', evidenceGrade: 'C',
  });
  try {
    await page.goto(`${site}/peptideos?q=E2E+Vial`);
    await page.getByRole('button', { name: `Comparar ${first.name}` }).click();
    await page.getByRole('button', { name: `Comparar ${second.name}` }).click();
    const tray = page.getByRole('complementary', { name: 'Comparação' });
    await expect(tray).toContainText('2/4');
    await tray.getByRole('link', { name: 'Comparar agora' }).click();
    await expect(page).toHaveURL(new RegExp(`/peptideos/comparar/(${first.slug}-vs-${second.slug}|${second.slug}-vs-${first.slug})$`, 'u'));
    await expect(page.locator('[data-design="public-compare"]')).toBeVisible();
    const row = page.getByRole('row', { name: /Meia-vida/u });
    await expect(row).toContainText('2 hours');
    await expect(row).toContainText('30 min');
    await expect(page.getByRole('heading', { name: 'Meia-vida lado a lado' })).toBeVisible();
    await page.goBack();
    await page.getByRole('complementary', { name: 'Comparação' }).getByRole('button', { name: 'Limpar' }).click();
    await expect(page.getByRole('complementary', { name: 'Comparação' })).toHaveCount(0);
    const missing = await page.goto(`${site}/peptideos/comparar/${first.slug}-vs-nao-existe`);
    expect(missing?.status()).toBe(404);
  } finally {
    await first.archive();
    await second.archive();
  }
});

test('guide pages and the glossary replace their coming-soon links', async ({ page, request }) => {
  await page.goto(`${site}/guia`);
  await expect(page.locator('[data-design="public-guide"]')).toBeVisible();
  await expect(page.getByRole('heading', { name: /Graus de evidência/u })).toBeVisible();
  const footer = page.locator('footer');
  await expect(footer.getByRole('link', { name: 'Guia', exact: true })).toHaveAttribute('href', '/guia');
  await expect(footer.getByRole('link', { name: 'Glossário' })).toHaveAttribute('href', '/glossario');
  await page.getByRole('link', { name: /Guia de reconstituição passo a passo/u }).click();
  await expect(page).toHaveURL(/\/guia\/reconstituicao$/u);
  await page.getByRole('button', { name: 'Iniciar', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pausar' })).toBeVisible();
  await page.getByRole('link', { name: 'concentração', exact: true }).click();
  await expect(page).toHaveURL(/\/glossario#concentracao$/u);
  await page.getByLabel('Buscar termo').fill('meia vida');
  await expect(page.locator('#meia-vida')).toBeVisible();
  await page.getByLabel('Buscar termo').fill('zzz');
  await expect(page.getByText('Nenhum termo encontrado. Tente outra palavra.')).toBeVisible();
  const sitemap = await request.get(`${site}/sitemap.xml`);
  const xml = await sitemap.text();
  ['/guia', '/guia/reconstituicao', '/glossario'].forEach((path) => expect(xml).toContain(`${path}</loc>`));
});
