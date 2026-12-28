import { expect, test, type Page } from '@playwright/test';
import { seedDietCatalog } from './diet-catalog-seed';
import {
  createOperator, db, findFood, holdRecipeCatalog, logMeal, member, openFoodRow, openLogger,
  pickFood, ptSite, resetAttempts, seedFood, signInCatalogEditorUi, signInMemberUi, site,
} from './nutrition-support';

// 008/T-035 (NFR-004): the automated half of the WCAG 2.1 AA check of the nutrition screens —
// every form control has an accessible name, every button has one, and each screen has one
// top-level heading. Covers the member screens (diary, foods, and the parts of Minha meta), the
// backoffice food editor including the provenance panel, and the public site food page. The
// manual half is the review note in the spec folder.

const memberScreens = [
  '/nutricao',
  '/nutricao?parte=refeicoes',
  '/nutricao?parte=dia',
  '/nutricao/plano',
  '/nutricao/plano?parte=dia',
  '/nutricao/plano?parte=compras',
  '/nutricao/alimentos',
  '/nutricao/alimentos?parte=catalogo',
  '/nutricao/alimentos?parte=receitas',
  '/nutricao/evolucao',
  '/nutricao/avaliacao',
  '/nutricao/avaliacao?parte=medidas',
  '/nutricao/avaliacao?parte=ficha',
  '/nutricao/dietas/vegana',
  '/nutricao/dietas/vegana?parte=prato',
  '/nutricao/dietas/vegana?parte=texto',
  '/nutricao/acessos',
];

let release: (() => Promise<void>) | undefined;

// The diet page needs its diet, and no other suite may be counted on to write it.
test.beforeAll(async () => {
  test.setTimeout(600_000);
  release = await holdRecipeCatalog();
  await seedDietCatalog();
});

test.afterAll(async () => {
  await release?.();
});

async function assertChrome(page: Page) {
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  const unnamedControls = await page.$$eval(
    'input:not([type="hidden"]), select, textarea',
    (nodes) => nodes.filter((node) => {
      const el = node as HTMLInputElement;
      const byLabel = el.id !== '' && document.querySelector(`label[for="${el.id}"]`) !== null;
      const byAria = (el.getAttribute('aria-label') ?? '').trim() !== '';
      const wrapped = el.closest('label') !== null;
      return !byLabel && !byAria && !wrapped;
    }).length,
  );
  expect(unnamedControls).toBe(0);
  const unnamedButtons = await page.$$eval(
    'button',
    (nodes) => nodes.filter((node) => {
      const el = node as HTMLButtonElement;
      const named = el.textContent?.trim() !== '' || (el.getAttribute('aria-label') ?? '').trim() !== '';
      return !named;
    }).length,
  );
  expect(unnamedButtons).toBe(0);
}

async function checkChrome(page: Page, path: string) {
  await page.goto(path);
  await assertChrome(page);
}

test('WCAG automated check of the nutrition screens', async ({ page, request }) => {
  test.setTimeout(240_000);
  const client = await db();
  let foodId = '';
  try {
    await resetAttempts(client);
    foodId = await seedFood(client, {
      namePt: 'Acessibilidade e2e',
      category: 'Outros',
      nutrients: { calories: 100, protein: 10 },
      confirmedFields: ['calories', 'protein'],
    });
  } finally {
    await client.end();
  }
  const { email, token } = await member(request, 'a11y');
  // One diary entry, so the per-entry grams control renders on the diary screen.
  await logMeal(request, token, foodId, 100, 'g');

  await signInMemberUi(page, email);
  await memberScreens.reduce<Promise<void>>(async (chain, path) => {
    await chain;
    await checkChrome(page, path);
  }, Promise.resolve());

  // 014/NFR-002: the logger and the own-food form hold most of the controls of the area.
  await page.goto('/nutricao');
  await openLogger(page, 'lunch');
  await pickFood(page, foodId, 'Acessibilidade e2e');
  await assertChrome(page);
  await page.getByTestId('nutrition-food-search').fill('');
  await page.getByRole('tab', { name: 'Meus' }).click();
  await page.getByTestId('nutrition-own-food-new').click();
  await assertChrome(page);

  // 014/NFR-002: the sheet of a food and the recipe form.
  await page.goto('/nutricao/alimentos?parte=catalogo');
  await page.getByTestId('foods-search').fill('Acessibilidade e2e');
  await page.getByTestId(`nutrition-food-${foodId}`).click();
  await expect(page.getByTestId(`food-sheet-${foodId}`)).toBeVisible();
  await assertChrome(page);
  await page.keyboard.press('Escape');
  await page.getByTestId('recipe-new').click();
  await pickFood(page, foodId, 'Acessibilidade e2e');
  await assertChrome(page);

  // 014/NFR-002: planning a meal, the planned day, and the dialogs of the plan.
  await page.goto('/nutricao/plano?parte=dia');
  await page.getByTestId('plan-edit-lunch').click();
  await pickFood(page, foodId, 'Acessibilidade e2e');
  await assertChrome(page);
  await page.getByTestId('plan-meal-save').click();
  await page.getByRole('tab', { name: /Compras/u }).click();
  await expect(page.getByTestId(`shopping-${foodId}`)).toBeVisible();
  await assertChrome(page);
  await page.getByTestId('plan-copy').click();
  await assertChrome(page);

  // The backoffice food editor, with the provenance panel open so its controls are checked.
  const operator = createOperator('catalog editor');
  await signInCatalogEditorUi(page, operator);
  await assertChrome(page);
  await findFood(page, 'Acessibilidade e2e', foodId);
  await openFoodRow(page, foodId);
  await page.getByTestId(`provenance-${foodId}`).click();
  await expect(page.getByTestId(`provenance-panel-${foodId}`)).toBeVisible();
  await assertChrome(page);

  // The public food page on the site.
  await checkChrome(page, `${ptSite(site, '/alimentos')}/${foodId}`);
});
