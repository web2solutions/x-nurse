import { randomUUID } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import {
  api, chooseFood, db, seedFoods, site, type SeedFoodInput,
} from './nutrition-support';
import { ptSite } from './origins';

// XNU-445, XNU-396 (023/FR-002, FR-004, 008/FR-014): the opening of the food list searches,
// narrows, ranks, and focuses one food, each number is the size of the list behind it, and the diet
// of a food comes from the review stored with it.

test.describe.configure({ timeout: 180_000 });

const wide = { width: 1280, height: 800 };
const phone = { width: 390, height: 844 };
const cards = (page: Page) => page.locator('[data-design="food-card"]');
const filters = (page: Page) => page.getByRole('list', { name: 'Filtros ativos' });
const board = (page: Page, version: 'desktop' | 'phone' = 'desktop') => page.locator(`[data-board="${version}"]`);
const places = (page: Page, version?: 'desktop' | 'phone') => board(page, version).getByRole('list', { name: 'Alimentos', exact: true });
const needs = (page: Page, version?: 'desktop' | 'phone') => board(page, version).locator('[data-need]');
const choice = (page: Page, label: string) => page.getByRole('combobox', { name: new RegExp(`^${label}`, 'u') });

/** The options of a choice, with the number each one announces. */
async function options(page: Page, label: string) {
  await expect(async () => {
    if (await choice(page, label).getAttribute('aria-expanded') !== 'true') await choice(page, label).click();
    await expect(page.getByRole('option').first()).toBeVisible({ timeout: 1_000 });
  }).toPass();
  const listed = await page.getByRole('option').evaluateAll((nodes) => nodes.map((node) => ({
    text: node.textContent ?? '', disabled: node.getAttribute('aria-disabled') === 'true',
  })));
  await page.keyboard.press('Escape');
  return listed.map(({ text, disabled }) => {
    const [, name = text, count] = /^(.*?)(\d+)$/u.exec(text) ?? [];
    return { name, count: count === undefined ? null : Number(count), disabled };
  });
}

/** Puts a food of the opening in focus. A press made before React starts is lost. */
async function focusFood(page: Page, name: string, version: 'desktop' | 'phone' = 'desktop') {
  await expect(async () => {
    // A completed click can replace the list before Playwright returns from that click.
    if (await places(page, version).count()) {
      await places(page, version).getByRole('button', { name: new RegExp(name, 'u') }).click({ timeout: 1_000 });
    }
    await expect(page.getByTestId('food-board')).toHaveAttribute('data-focused', 'true', { timeout: 1_000 });
    await expect(board(page, version).locator('[data-name-strip] [aria-current="true"]')).toHaveText(name);
  }).toPass();
}

async function expectAccessible(page: Page) {
  await (['dark', 'light'] as const).reduce(async (chain, mode) => {
    await chain;
    // A color half way between the two themes is not one a reader stops at.
    await page.evaluate(async (value) => {
      document.documentElement.dataset.mode = value;
      await new Promise(requestAnimationFrame);
      await Promise.allSettled(document.getAnimations()
        .filter((motion) => motion instanceof CSSTransition).map(({ finished }) => finished));
    }, mode);
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(violations.map(({ id, nodes }) => ({
      mode, id, targets: nodes.map(({ target, failureSummary }) => [target, failureSummary]),
    }))).toEqual([]);
  }, Promise.resolve());
}

/** Starts with a letter: a search of digits alone reads a barcode. */
const newTag = () => `h${randomUUID().slice(0, 7)}`;

/** Foods with every value confirmed, so the launch switch of another suite changes nothing here. */
const seed = (foods: SeedFoodInput[]) => seedFoods(foods.map((food) => ({
  ...food, confirmedFields: Object.keys(food.nutrients ?? {}),
})));

const sideways = (page: Page) => page.evaluate(() => (
  document.documentElement.scrollWidth - document.documentElement.clientWidth
));

/** Four foods that only this test finds, with and without a review. */
async function withFoods(run: (tag: string, ids: string[]) => Promise<void>) {
  const tag = newTag();
  const nutrients = {
    calories: 100, protein: 10, carbohydrate: 5, fat: 4,
  };
  const ids = await seed([
    {
      namePt: `Bife ${tag}`, category: 'Carnes', nutrients, diets: ['cetogenica', 'atkins', 'low-carb', 'paleo'],
    },
    {
      namePt: `Coxa ${tag}`, category: 'Carnes', nutrients, diets: ['atkins'],
    },
    {
      namePt: `Folha ${tag}`, category: 'Vegetais', nutrients, diets: ['vegana', 'atkins'],
    },
    {
      namePt: `Bala ${tag}`, category: 'Doces', nutrients, diets: [],
    },
    { namePt: `Novo ${tag}`, category: 'Outros', nutrients },
  ]);
  try {
    await run(tag, ids);
  } finally {
    const client = await db();
    try {
      await client.query('DELETE FROM foods WHERE id = ANY($1)', [ids]);
    } finally {
      await client.end();
    }
  }
}

/** Twelve foods of one group, from 12 g of protein down to 1 g. */
async function withRanking(run: (tag: string, ids: string[]) => Promise<void>) {
  const tag = newTag();
  const ids = await seed(Array.from({ length: 12 }, (_, index) => ({
    namePt: `Corte${String(index + 1).padStart(2, '0')} ${tag}`,
    category: 'Carnes',
    diets: [],
    nutrients: {
      calories: 100,
      protein: 12 - index,
      carbohydrate: 5,
      fat: 4,
      vitaminC: 45,
      iron: 0.2,
      fiber: 0,
    },
  })));
  try {
    await run(tag, ids);
  } finally {
    const client = await db();
    try {
      await client.query('DELETE FROM foods WHERE id = ANY($1)', [ids]);
    } finally {
      await client.end();
    }
  }
}

test('023/AC-002.1 each option says how many foods its click lists', async ({ page }) => {
  await withFoods(async (tag) => {
    await page.goto(`${ptSite(site, '/alimentos')}?q=${tag}&dieta=atkins`);
    await expect(cards(page)).toHaveCount(3);
    const groups = await options(page, 'Grupo');
    const count = (name: string) => groups.find((group) => group.name === name);
    expect(count('Carnes')).toMatchObject({ count: 2, disabled: false });
    expect(count('Vegetais')).toMatchObject({ count: 1, disabled: false });
    expect(count('Doces')).toMatchObject({ count: 0, disabled: true });

    await chooseFood(page, 'Grupo', /^Carnes/u, /categoria=Carnes/u);
    await expect(page).toHaveURL(/dieta=atkins/u);
    await expect(cards(page)).toHaveCount(2);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('2');
    expect((await options(page, 'Dieta')).find(({ name }) => name === 'Cetogênica')?.count).toBe(1);
    await chooseFood(page, 'Dieta', /^Cetogênica/u, /dieta=cetogenica/u);
    await expect(cards(page)).toHaveCount(1);
    await expect(cards(page)).toContainText(`Bife ${tag}`);
  });
});

test('023/AC-002.2, AC-002.11 the search suggests foods and keeps the filters, also without scripts', async ({ page, browser }) => {
  await withFoods(async (tag) => {
    await page.goto(`${ptSite(site, '/alimentos')}?categoria=Carnes&ordem=gordura`);
    const field = page.getByRole('search').getByRole('combobox', { name: 'Buscar alimento' });
    await expect(async () => {
      await field.fill('');
      await field.pressSequentially(`Folha ${tag}`);
      await expect(page.getByRole('listbox', { name: 'Alimentos sugeridos' }).getByRole('option')).toHaveCount(1, { timeout: 1_000 });
    }).toPass();
    // A suggestion goes in focus even when the filters leave it out, and they stay.
    await field.press('ArrowDown');
    await field.press('Enter');
    await expect(page.getByTestId('food-board')).toHaveAttribute('data-focused', 'true');
    await expect(board(page)).toContainText(`Folha ${tag}`);
    await expect(page).toHaveURL(/categoria=Carnes.*alimento=/u);

    await expect(async () => {
      await field.fill(tag);
      await field.press('Enter');
      await expect(page).toHaveURL(new RegExp(`q=${tag}`, 'u'), { timeout: 3_000 });
    }).toPass();
    await expect(page).toHaveURL(/categoria=Carnes/u);
    await expect(page).toHaveURL(/ordem=gordura/u);
    await expect(cards(page)).toHaveCount(2);

    const context = await browser.newContext({ javaScriptEnabled: false });
    try {
      const plain = await context.newPage();
      await plain.goto(`${ptSite(site, '/alimentos')}?q=${tag}`);
      await plain.locator('select[name="dieta"]').selectOption('vegana');
      await plain.getByRole('form', { name: 'Grupo, dieta e ordem' }).getByRole('button', { name: 'Aplicar' }).click();
      await expect(plain).toHaveURL(new RegExp(`q=${tag}`, 'u'));
      await expect(cards(plain)).toHaveCount(1);
      await expect(cards(plain)).toContainText(`Folha ${tag}`);
    } finally {
      await context.close();
    }
  });
});

test('023/AC-002.5, AC-002.6, AC-002.8 a food goes in focus, changes, and gives the list back', async ({ page }) => {
  await withRanking(async (tag, ids) => {
    await page.setViewportSize(wide);
    const asked: string[] = [];
    page.on('request', (request) => {
      const id = /\/v1\/public\/alimentos\/([\w-]+)$/u.exec(request.url())?.[1];
      if (id) asked.push(id);
    });
    await page.goto(`${ptSite(site, '/alimentos')}?q=${tag}&categoria=Carnes`);
    await expect(places(page).getByRole('listitem')).toHaveCount(10);
    await expect(places(page).getByRole('listitem').first()).toContainText(`Corte01 ${tag}`);
    await expect(needs(page).first()).toBeVisible();

    await focusFood(page, `Corte03 ${tag}`);
    await expect(page).toHaveURL(new RegExp(`/pt/foods\\?.*alimento=${ids[2]}`, 'u'));
    await expect(places(page)).toHaveCount(0);
    await expect(needs(page)).toHaveCount(23);
    await expect(board(page).locator('[data-need="vitaminC"]')).toContainText('50%');
    await expect(board(page).locator('[data-need="vitaminC"]')).toContainText('45 / 90 mg');
    // A small amount and an absent one are said, not dropped.
    await expect(board(page).locator('[data-need="iron"]')).toContainText('3%');
    await expect(board(page).locator('[data-need="zinc"]')).toContainText('sem dado');
    await expect(board(page)).toContainText('masculino');
    await expect(board(page)).toContainText('31 a 50 anos');

    const row = board(page).getByRole('group', { name: 'Alimentos da lista' });
    await row.getByRole('button', { name: `Corte04 ${tag}` }).click();
    await expect(page).toHaveURL(new RegExp(`alimento=${ids[3]}`, 'u'));
    await expect(board(page).getByRole('link', { name: 'Abrir ficha completa' })).toHaveAttribute('href', `/pt/foods/${ids[3]}`);
    await expect(needs(page)).toHaveCount(23);
    // The visible initial food and each new focus are read once; going back reuses that read.
    await page.goBack();
    await expect(row.locator('[aria-current="true"]')).toHaveText(`Corte03 ${tag}`);
    await expect(needs(page)).toHaveCount(23);
    expect(asked).toEqual([ids[0], ids[2], ids[3]]);

    await board(page).getByRole('button', { name: 'Voltar à lista' }).click();
    await expect(places(page).locator('[aria-current="true"]')).toContainText(`Corte03 ${tag}`);
    await expect(page).not.toHaveURL(/alimento=/u);
    await board(page).getByRole('button', { name: 'Próximos alimentos' }).click();
    await expect(places(page).getByRole('listitem')).toHaveCount(2);
    await page.goBack();
    await expect(places(page).getByRole('listitem')).toHaveCount(10);

    await focusFood(page, `Corte02 ${tag}`);
    await board(page).getByRole('link', { name: 'Abrir ficha completa' }).click();
    await expect(page).toHaveURL(`${ptSite(site, '/alimentos')}/${ids[1]}`);
  });
});

test('023/AC-002.8 a failed read of the vitamins says so and can be tried again', async ({ page }) => {
  await withRanking(async (tag) => {
    await page.goto(`${ptSite(site, '/alimentos')}?q=${tag}`);
    let down = true;
    await page.route(/\/v1\/public\/alimentos\/[\w-]+$/u, (route) => (down ? route.abort() : route.continue()));
    await focusFood(page, `Corte05 ${tag}`);
    await expect(board(page).getByRole('status')).toContainText('Não foi possível carregar');
    down = false;
    await board(page).getByRole('button', { name: 'Tentar de novo' }).click();
    await expect(needs(page)).toHaveCount(23);
  });
});

test('023/AC-002.8 the cards come 24 at a time', async ({ page }) => {
  const tag = newTag();
  const ids = await seed(Array.from({ length: 25 }, (_, index) => ({
    namePt: `Lote${index} ${tag}`, category: 'Outros', nutrients: { calories: 10 },
  })));
  try {
    await page.goto(`${ptSite(site, '/alimentos')}?q=${tag}`);
    await expect(cards(page)).toHaveCount(24);
    await expect(page.getByText('24 de 25 alimentos')).toBeVisible();
    await page.getByRole('link', { name: 'Mostrar mais' }).click();
    await expect(cards(page)).toHaveCount(25);
    await expect(page.getByRole('link', { name: 'Mostrar mais' })).toHaveCount(0);
  } finally {
    const client = await db();
    try {
      await client.query('DELETE FROM foods WHERE id = ANY($1)', [ids]);
    } finally {
      await client.end();
    }
  }
});

test('023/AC-002.9 milk to drink is in dairy and in drinks, and eggs are a group', async ({ page }) => {
  const tag = newTag();
  const nutrients = {
    calories: 60, protein: 3, carbohydrate: 5, fat: 3,
  };
  const ids = await seed([
    { namePt: `Leite ${tag}`, category: 'Laticínios', nutrients },
    { namePt: `Queijo ${tag}`, category: 'Laticínios', nutrients },
    { namePt: `Ovo ${tag}`, category: 'Ovos', nutrients },
  ]);
  try {
    await page.goto(`${ptSite(site, '/alimentos')}?q=${tag}`);
    await chooseFood(page, 'Grupo', /^Bebidas/u, /categoria=Bebidas/u);
    await expect(cards(page)).toHaveCount(1);
    await expect(cards(page)).toContainText(`Leite ${tag}`);
    // A drink stands in a glass.
    await expect(board(page).getByLabel(`Copo com 100 g de Leite ${tag} em 3D`).first()).toBeVisible();
    await chooseFood(page, 'Grupo', /^Leite e laticínios/u, /categoria=Latic/u);
    await expect(cards(page)).toHaveCount(2);
    await chooseFood(page, 'Grupo', /^Ovos/u, /categoria=Ovos/u);
    await expect(cards(page)).toHaveCount(1);
    await expect(board(page).getByLabel(`Prato com 100 g de Ovo ${tag} em 3D`).first()).toBeVisible();
  } finally {
    const client = await db();
    try {
      await client.query('DELETE FROM foods WHERE id = ANY($1)', [ids]);
    } finally {
      await client.end();
    }
  }
});

test('023/AC-002.3 every filter in force shows and comes off, also from an empty result', async ({ page }) => {
  await withFoods(async (tag) => {
    await page.goto(`${ptSite(site, '/alimentos')}?q=${tag}&categoria=Doces&dieta=vegana&ordem=gordura`);
    await expect(cards(page)).toHaveCount(0);
    await expect(page.getByText('Nada encontrado')).toBeVisible();
    await expect(filters(page).getByRole('link', { name: /^Remover filtro/u })).toHaveCount(3);
    await filters(page).getByRole('link', { name: 'Remover filtro: Doces' }).click();
    await expect(cards(page)).toHaveCount(1);
    await expect(page).toHaveURL(/dieta=vegana/u);
    await page.goto(`${ptSite(site, '/alimentos')}?q=${tag}&categoria=Doces&dieta=vegana&ordem=gordura`);
    await page.getByRole('link', { name: 'Limpar tudo' }).last().click();
    await expect(page).toHaveURL(`${ptSite(site, '/alimentos')}?ordem=gordura`);
    await expect(filters(page)).toHaveCount(0);
  });
});

test('023/AC-002.4 an old address with a diet that leaves nothing out lists every food', async ({ page }) => {
  await withFoods(async (tag) => {
    await page.goto(`${ptSite(site, '/alimentos')}?q=${tag}&dieta=iifym`);
    await expect(cards(page)).toHaveCount(5);
    await expect(filters(page).getByRole('link', { name: /^Remover filtro/u })).toHaveCount(1);
    const names = (await options(page, 'Dieta')).map(({ name }) => name);
    expect(names).toContain('Vegana');
    expect(names.join()).not.toMatch(/IIFYM|flex|jejum/iu);
  });
});

test('023/AC-004.1, AC-004.3 the review shows on the card and the page, and its absence is said', async ({ page, request }) => {
  await withFoods(async (tag, ids) => {
    const { foods } = await (await request.get(`${api}/v1/public/alimentos?q=${tag}`)).json() as {
      foods: { id: string; diets: string[] | null }[];
    };
    const stored = Object.fromEntries(foods.map(({ id, diets }) => [id, diets]));
    expect(stored[ids[2]!]).toEqual(['vegana', 'atkins']);
    expect(stored[ids[3]!]).toEqual([]);
    expect(stored[ids[4]!]).toBeNull();

    await page.goto(`${ptSite(site, '/alimentos')}?q=${tag}`);
    await expect(cards(page).filter({ hasText: `Folha ${tag}` }).getByRole('list', { name: 'Cabe nas dietas' }))
      .toContainText('Vegana');
    await expect(cards(page).filter({ hasText: `Novo ${tag}` }).getByTestId('food-diets-none'))
      .toHaveText('Sem classificação de dieta');
    await expect(cards(page).filter({ hasText: `Bala ${tag}` }).getByTestId('food-diets-none'))
      .toHaveText('Não marcado em nenhuma das 8 dietas');
    const diets = ['cetogenica', 'low-carb', 'atkins', 'mediterranea', 'paleo', 'vegana', 'dash', 'detox'];
    await diets.reduce(async (chain, diet) => {
      await chain;
      await page.goto(`${ptSite(site, '/alimentos')}?q=${tag}&dieta=${diet}`);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(cards(page).filter({ hasText: `Novo ${tag}` })).toHaveCount(0);
    }, Promise.resolve());

    await page.goto(`${ptSite(site, '/alimentos')}/${ids[0]}`);
    await expect(page.getByRole('list', { name: 'Cabe nas dietas' })).toContainText('Cetogênica');
    await page.goto(`${ptSite(site, '/alimentos')}/${ids[4]}`);
    await expect(page.getByTestId('food-diets-none')).toHaveText('Sem classificação de dieta');
  });
});

test('023/AC-002.10 the diet choice explains each diet with the text of the catalog', async ({ page, request }) => {
  const client = await db();
  try {
    await client.query(`INSERT INTO diet_pages (slug, name, summary, body, sort)
      VALUES ('vegana', 'Vegana', 'Sem animal.', 'Sem animal.', 6) ON CONFLICT DO NOTHING`);
  } finally {
    await client.end();
  }
  const { diets } = await (await request.get(`${api}/v1/public/dietas`)).json() as {
    diets: { slug: string; name: string; summary: string }[];
  };
  const vegan = diets.find(({ slug }) => slug === 'vegana')!;
  await withFoods(async (tag) => {
    await page.goto(`${ptSite(site, '/alimentos')}?q=${tag}`);
    await page.getByRole('button', { name: 'O que é cada dieta' }).click();
    const panel = page.getByRole('dialog', { name: 'O que é cada dieta' });
    await expect(panel).toBeVisible();
    await expect(panel).toContainText(vegan.name);
    await expect(panel).toContainText(vegan.summary);
    await expectAccessible(page);
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
  });
});

test('023/AC-002.7 the desktop version fits, takes the keyboard, and passes WCAG AA', async ({ page }) => {
  await withRanking(async (tag) => {
    await page.setViewportSize(wide);
    await page.goto(`${ptSite(site, '/alimentos')}?q=${tag}`);
    await expect(board(page)).toBeVisible();
    await expect(board(page, 'phone')).toBeHidden();
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    const group = choice(page, 'Grupo');
    await group.focus();
    expect(await group.evaluate((node) => {
      const { outlineStyle, boxShadow } = getComputedStyle(node);
      return outlineStyle !== 'none' || boxShadow !== 'none';
    })).toBe(true);
    // The whole way with the keyboard: open the choice, take the group, focus a food, and return.
    await expect(async () => {
      await group.press('ArrowDown');
      await expect(group).toHaveAttribute('aria-expanded', 'true', { timeout: 500 });
    }).toPass();
    await expectAccessible(page);
    await group.press('c');
    await group.press('Enter');
    await expect(page).toHaveURL(/categoria=Carnes/u);
    await places(page).getByRole('button', { name: /Corte02/u }).press('Enter');
    await expect(needs(page)).toHaveCount(23);
    await expect(board(page).getByRole('button', { name: 'Voltar à lista' })).toBeFocused();
    await expectAccessible(page);
    await page.keyboard.press('Enter');
    await expect(places(page).getByRole('button', { name: /Corte02/u })).toBeFocused();
    await expectAccessible(page);
  });
});

test('023/AC-002.7 the phone version lists five, focuses, and never scrolls sideways', async ({ page }) => {
  await withRanking(async (tag) => {
    await page.setViewportSize(phone);
    await page.goto(`${ptSite(site, '/alimentos')}?q=${tag}`);
    await expect(board(page)).toBeHidden();
    await expect(places(page, 'phone').getByRole('listitem')).toHaveCount(5);
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    await expectAccessible(page);
    await focusFood(page, `Corte02 ${tag}`, 'phone');
    await expect(needs(page, 'phone')).toHaveCount(23);
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    const row = board(page, 'phone').getByRole('group', { name: 'Alimentos da lista' });
    expect(await row.locator('ul').evaluate((node) => getComputedStyle(node).overflowX)).not.toMatch(/auto|scroll/u);
    await expectAccessible(page);
    await page.goBack();
    await expect(places(page, 'phone').getByRole('listitem')).toHaveCount(5);
  });
});

test('005/AC-029.6, 039/AC-005.2 an incomplete food stays selectable and native filters are not cached', async ({ page, browser }) => {
  const tag = newTag();
  const ids = await seed([{
    namePt: `Sem composição ${tag}`,
    nameEn: `Incomplete ${tag}`,
    category: 'Frutas',
    nutrients: {},
  }]);
  try {
    const client = await db();
    try {
      // Glycemic index is a sourced food field, not a macronutrient row.
      await client.query(
        'UPDATE foods SET glycemic_index = 30, glycemic_rank = $2, glycemic_source = $3 WHERE id = $1',
        [ids[0], 'table', 'e2e-native-filter'],
      );
      await client.query(
        'INSERT INTO food_confirmations (food_id, field) VALUES ($1, $2)',
        [ids[0], 'glycemicIndex'],
      );
    } finally { await client.end(); }
    await page.goto(`${ptSite(site, '/alimentos')}?q=${tag}`);
    await expect(places(page).getByRole('listitem')).toHaveCount(1);
    await focusFood(page, `Sem composição ${tag}`);
    await expect(board(page).getByTestId('food-macros-missing')).toBeVisible();
    await expect(board(page).getByRole('link', { name: 'Abrir ficha completa' })).toHaveAttribute('href', new RegExp(ids[0]!));
    const plain = await browser.newContext({ javaScriptEnabled: false });
    try {
      const native = await plain.newPage();
      await native.goto(`${ptSite(site, '/alimentos')}?q=${tag}`);
      const form = native.getByRole('form', { name: 'Grupo, dieta e ordem' });
      await form.locator('select[name="categoria"]').selectOption('Frutas');
      const [response] = await Promise.all([
        native.waitForNavigation(),
        form.getByRole('button', { name: 'Aplicar' }).click(),
      ]);
      await expect(native).toHaveURL(new RegExp(`q=${tag}`, 'u'));
      expect(response?.headers()['cache-control']).toContain('no-store');
      await expect(cards(native)).toHaveCount(1);
      await expect(cards(native)).toContainText(`Sem composição ${tag}`);
      await expect(native.locator('input[name="q"]').first()).toHaveValue(tag);
      const glycemic = native.getByRole('form', { name: 'Opções da lista' });
      await glycemic.locator('select[name="glicemia"]').selectOption('baixo');
      const [glycemicResponse] = await Promise.all([
        native.waitForNavigation(),
        glycemic.getByRole('button', { name: 'Aplicar' }).click(),
      ]);
      await expect(native).toHaveURL(/glicemia=baixo/u);
      await expect(native).toHaveURL(new RegExp(`q=${tag}`, 'u'));
      await expect(native).toHaveURL(/categoria=Frutas/u);
      expect(glycemicResponse?.headers()['cache-control']).toContain('no-store');
      await expect(cards(native)).toHaveCount(1);
    } finally {
      await plain.close();
    }
  } finally {
    const client = await db();
    try { await client.query('DELETE FROM foods WHERE id = ANY($1)', [ids]); } finally { await client.end(); }
  }
});

test('032/FR-004 the English food opening keeps its guide and controls in English', async ({ page }) => {
  await withFoods(async (tag, ids) => {
    const client = await db();
    try {
      await client.query('UPDATE foods SET name_en = $2 WHERE id = $1', [ids[0], `Zucchini ${tag}`]);
      await client.query('UPDATE foods SET name_en = $2 WHERE id = $1', [ids[1], `Apple ${tag}`]);
    } finally { await client.end(); }
    await page.goto(`${site}/en/foods?q=${tag}&ordem=nome`);
    await expect(cards(page).first().getByRole('heading')).toHaveText(`Apple ${tag}`);
    await expect(cards(page).last().getByRole('heading')).toHaveText(`Zucchini ${tag}`);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('foods');
    await expect(page.locator('[data-list-opening]').getByRole('link', { name: 'Open the guide' }))
      .toHaveAttribute('href', '/en/guide/foods');
    await expect(page.getByRole('search').getByRole('combobox', { name: 'Search food' })).toBeVisible();
    await expect(page.getByRole('combobox', { name: /^Group/u })).toBeVisible();
    await board(page).getByRole('list', { name: 'Foods', exact: true })
      .getByRole('button', { name: new RegExp(`Apple ${tag}`, 'u') }).click();
    await expect(page.getByTestId('food-board')).toHaveAttribute('data-focused', 'true');
    await expect(board(page).getByRole('heading', { name: 'Vitamins and minerals', exact: true })).toBeVisible();
    await expect(board(page).getByRole('heading', { name: 'Reference profile', exact: true })).toBeVisible();
    await expect(board(page)).toContainText('31 to 50 years');
    await expect(board(page).getByRole('group', { name: 'Foods in the list' })).toBeVisible();
    const search = page.getByRole('search').getByRole('combobox', { name: 'Search food' });
    await search.fill('NoSuchPublishedFood');
    await expect(page.getByRole('listbox', { name: 'Suggested foods' })).toBeVisible();
    await expect(page.getByRole('option', { name: 'No food with this name.', exact: true })).toBeVisible();
  });
});

test('039/AC-005.2, 023/FR-002 native food state and expanded navigation share one selection', async ({ page, browser }) => {
  await withRanking(async (tag, ids) => {
    const base = `${ptSite(site, '/alimentos')}?q=${tag}&mostrar=48`;
    const context = await browser.newContext({ javaScriptEnabled: false });
    try {
      const native = await context.newPage();
      await native.goto(`${base}&sem_scripts=1&inicio=11`);
      await expect(places(native).getByRole('listitem')).toHaveCount(2);
      await expect(places(native).getByRole('listitem').first()).toContainText(`Corte11 ${tag}`);
      await native.goto(`${base}&sem_scripts=1&alimento=${ids[10]}`);
      await expect(native.getByTestId('food-board')).toHaveAttribute('data-focused', 'true');
      await expect(board(native).locator('[data-name-strip] [aria-current="true"]'))
        .toHaveText(`Corte11 ${tag}`);
    } finally {
      await context.close();
    }
    await page.goto(base);
    await board(page).getByRole('button', { name: 'Próximos alimentos', exact: true }).click();
    await expect(page).toHaveURL(/mostrar=48/u);
    await focusFood(page, `Corte11 ${tag}`);
    await expect(page).toHaveURL(/mostrar=48/u);
    await board(page).getByRole('button', { name: 'Voltar à lista', exact: true }).click();
    await expect(page).toHaveURL(/mostrar=48/u);
    // 023/T-033: suggestion focus keeps expansion; history and explore keep the selected page.
    const field = page.getByRole('search').getByRole('combobox', { name: 'Buscar alimento' });
    await field.fill(`Corte12 ${tag}`);
    await expect(page.getByRole('listbox').getByRole('option')).toHaveCount(1);
    await field.press('ArrowDown');
    await field.press('Enter');
    await expect(page).toHaveURL(/mostrar=48/u);
    await expect.poll(() => new URL(page.url()).searchParams.get('alimento')).toBe(ids[11]);
    expect(new URL(page.url()).searchParams.has('inicio')).toBe(false);
    await page.goBack();
    await expect(page).toHaveURL(/mostrar=48.*inicio=11/u);
    await page.goForward();
    await expect.poll(() => new URL(page.url()).searchParams.get('alimento')).toBe(ids[11]);
    await board(page).getByRole('button', { name: 'Voltar à lista', exact: true }).click();
    await expect(page).toHaveURL(/mostrar=48.*inicio=11/u);
    await expect(places(page).locator('[aria-current="true"]')).toContainText(`Corte12 ${tag}`);
  });
});

test('023/FR-002 focus names stay complete and an empty result safely replaces focus', async ({ page }) => {
  await withFoods(async (tag, ids) => {
    const name = `Alimento com o nome publicado completo e qualificador que distingue a composição e a apresentação disponível ${tag}`;
    const client = await db();
    try {
      await client.query('UPDATE foods SET name_pt = $2 WHERE id = $1', [ids[0], name]);
    } finally {
      await client.end();
    }
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.setViewportSize(wide);
    await page.goto(`${ptSite(site, '/alimentos')}?q=${tag}`);
    await focusFood(page, name);
    const selected = board(page).locator('[data-name-strip] [aria-current="true"]');
    await expect(selected).toHaveText(name);
    const readable = () => selected.evaluate((node) => {
      const style = getComputedStyle(node);
      return style.textOverflow !== 'ellipsis'
        && node.scrollWidth <= node.clientWidth + 1 && node.scrollHeight <= node.clientHeight + 1;
    });
    expect(await readable()).toBe(true);
    expect(await sideways(page)).toBeLessThanOrEqual(1);
    await page.setViewportSize(phone);
    const selectedPhone = board(page, 'phone').locator('[data-name-strip] [aria-current="true"]');
    await expect(selectedPhone).toHaveText(name);
    expect(await selectedPhone.evaluate((node) => (
      getComputedStyle(node).textOverflow !== 'ellipsis'
      && node.scrollWidth <= node.clientWidth + 1 && node.scrollHeight <= node.clientHeight + 1
    ))).toBe(true);
    expect(await sideways(page)).toBeLessThanOrEqual(1);
    const search = page.getByRole('combobox', { name: 'Buscar alimento', exact: true });
    await search.fill(`missing-${tag}`);
    await search.press('Enter');
    await expect(page.getByTestId('food-board')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
});

test('005/T-069 a new native food filter resets expansion and preserves the selection', async ({ browser }) => {
  const tag = newTag();
  const ids = await seed(Array.from({ length: 25 }, (_, index) => ({
    namePt: `Corte ${index} ${tag}`,
    category: 'Carnes',
    diets: ['atkins'],
    nutrients: {
      calories: 100, protein: 10, carbohydrate: 5, fat: 4,
    },
  })));
  const context = await browser.newContext({ javaScriptEnabled: false });
  try {
    const native = await context.newPage();
    const opened = await native.goto(`${site}/pt/foods?sem_scripts=1&q=${tag}&dieta=atkins&mostrar=48`);
    expect(opened?.status()).toBe(200);
    await expect(cards(native)).toHaveCount(25);
    const form = native.getByRole('form', { name: 'Grupo, dieta e ordem' });
    await form.locator('select[name="categoria"]').selectOption('Carnes');
    const [response] = await Promise.all([
      native.waitForNavigation(), form.getByRole('button', { name: 'Aplicar' }).click(),
    ]);
    expect(response?.status()).toBe(200);
    expect(response?.headers()['cache-control']).toContain('no-store');
    const selected = new URL(native.url()).searchParams;
    expect(selected.get('q')).toBe(tag);
    expect(selected.get('dieta')).toBe('atkins');
    expect(selected.get('categoria')).toBe('Carnes');
    expect(selected.get('sem_scripts')).toBe('1');
    expect(selected.get('mostrar')).toBeNull();
    await expect(cards(native)).toHaveCount(24);
  } finally {
    await context.close();
    const client = await db();
    try { await client.query('DELETE FROM foods WHERE id=ANY($1)', [ids]); } finally { await client.end(); }
  }
});
