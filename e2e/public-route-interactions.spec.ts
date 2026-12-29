import { expect, test } from '@playwright/test';
// eslint-disable-next-line import/no-relative-packages -- isolated browser workspace source
import { legalDocumentListSchema } from '../packages/contracts/src/legal';
import { origins, ptSite } from './origins';
import { publishProduct } from './support';

const site = process.env.PUBLIC_VISUAL_SITE ?? origins.site;

// 009/FR-003, FR-008, FR-009: read-only browser proof on the actual site/API/database.
// XNU-178: the explorer is the catalog map of 005/FR-027: plain links, so Tab moves focus and
// Enter opens the catalog.
test('home explorer supports keyboard navigation and real destinations', async ({ page, request }) => {
  test.setTimeout(120_000);
  const noShelf = { sealedShelfDays: null, reconstitutedShelfDays: null };
  const product = process.env.PUBLIC_VISUAL_SITE ? null : await publishProduct(request, noShelf);
  try {
    await page.goto(ptSite(site, '/'));
    await page.getByRole('link', { name: 'Explorar catálogos' }).focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#catalogos$/u);
    await expect(page.getByRole('heading', { name: 'Escolha um composto. Veja tudo sobre ele.' })).toBeInViewport();
    const peptides = page.getByRole('navigation', { name: 'Mapa dos catálogos' }).getByRole('link', { name: /Peptídeos/u });
    await peptides.focus();
    await expect(peptides).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/pt\/peptides$/u);
  } finally {
    await product?.archive();
  }
});

test('calculator diagram follows inputs and invalid values suppress results', async ({ page }) => {
  await page.goto(`${ptSite(site, '/calculadoras')}`);
  await page.getByLabel('Frasco (mg)').fill('10');
  await page.getByLabel('Água (ml)').fill('2');
  await page.getByLabel('Dose (mcg)').fill('100');
  await expect(page.getByRole('img', { name: /5 mg\/mL/u })).toBeVisible();
  await expect(page.getByText('2.0', { exact: false }).first()).toBeVisible();
  await page.getByText('Entender o cálculo', { exact: true }).click();
  await expect(page.getByText(/0.020 mL/u)).toBeVisible();
  await page.getByLabel('Água (ml)').fill('0');
  // XNU-141, 009/FR-008: exclude framework compilation status outside the calculator page.
  await expect(page.getByRole('main').getByRole('status')).toContainText('maiores que zero');
  await expect(page.getByText('Volume na escala U-100')).toHaveCount(0);
});

[
  {
    label: 'overflow', vial: '1e308', water: '1e-308', dose: '1',
  },
  {
    label: 'concentration underflow', vial: '1e-308', water: '1e308', dose: '1',
  },
  {
    label: 'volume underflow', vial: '1', water: '1', dose: '1e-320',
  },
].forEach(({
  label, vial, water, dose,
}) => {
  test(`009/FR-008 calculator suppresses ${label} from finite inputs`, async ({ page }) => {
    await page.goto(`${ptSite(site, '/calculadoras')}`);
    await page.getByLabel('Frasco (mg)').fill(vial);
    await page.getByLabel('Água (ml)').fill(water);
    await page.getByLabel('Dose (mcg)').fill(dose);
    await expect(page.getByRole('main').getByRole('status')).toContainText('precisão do cálculo');
    await expect(page.getByText('Volume na escala U-100')).toHaveCount(0);
    await expect(page.getByRole('img', { name: /mg\/mL/u })).toHaveCount(0);
    await expect(page.locator('main')).not.toContainText('Infinity');
    await expect(page.locator('main')).not.toContainText('NaN');
  });
});

test('009/NFR-001 mobile menu exposes its expanded state and controlled navigation', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(ptSite(site, '/'));
  const toggle = page.getByRole('button', { name: 'Abrir menu' });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  const menuId = await toggle.getAttribute('aria-controls');
  expect(menuId).toBeTruthy();
  const navigation = page.locator(`[id="${menuId}"]`);
  await expect(navigation).toHaveAttribute('aria-label', 'Principal (móvel)');
  await expect(navigation).toBeHidden();
  await toggle.click();
  const close = page.getByRole('button', { name: 'Fechar menu' });
  await expect(close).toHaveAttribute('aria-expanded', 'true');
  await expect(navigation).toBeVisible();
  await close.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(navigation).toBeHidden();
});

// 005/FR-015, 009/T-051: an official publication replaces the preliminary draft.
test('legal section index reaches the complete text', async ({ page, request }) => {
  const response = await request.get(`${site}/v1/public/legal`);
  expect(response.status()).toBe(200);
  const { documents } = legalDocumentListSchema.parse(await response.json());
  const published = documents.find((document) => document.kind === 'privacy');
  await page.goto(`${ptSite(site, '/privacidade')}`);
  if (published) {
    const legal = page.locator('[data-design="public-legal"]');
    await expect(legal).toBeVisible();
    await expect(legal.getByRole('heading', { level: 1, name: 'Política de privacidade' })).toBeVisible();
    await expect(legal.getByText(`Versão ${published.version}`, { exact: true })).toBeVisible();
    await expect(legal.locator('article p')).toHaveText(published.bodyPt.split(/\n{2,}/u));
  } else {
    await page.getByRole('navigation', { name: 'Seções do documento' }).getByRole('link', { name: '4. Seus direitos' }).click();
    await expect(page).toHaveURL(/#secao-4$/u);
    await expect(page.locator('#secao-4')).toContainText('remoção de uma conta começa no suporte');
  }
});

test('public route families fit 390px and load actual display font', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await ['/', '/peptideos', '/suplementos', '/calculadoras', '/termos', '/privacidade', '/em-breve?de=guia', '/pagina-ausente'].reduce(async (previous, path) => {
    await previous;
    await page.goto(ptSite(site, path));
    await page.evaluate(() => document.fonts.ready);
    const result = await page.locator('h1').evaluate((heading) => {
      const family = getComputedStyle(heading).fontFamily;
      return {
        fontReady: document.fonts.check(`${getComputedStyle(heading).fontWeight} 32px ${family.split(',')[0]}`),
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        display: getComputedStyle(document.body).getPropertyValue('--font-display').trim(),
      };
    });
    expect(result.fontReady, path).toBe(true);
    expect(result.display, path).not.toBe('');
    expect(result.overflow, path).toBe(false);
  }, Promise.resolve());
});
