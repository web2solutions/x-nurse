import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { origins, ptPublicPath, ptSite } from './origins';
import { publishProduct } from './support';
import { seedFood } from './nutrition-support';
import { db, seedProgram, withLaunchState } from './training-support';

// XNU-179 (005/AC-029.4 to AC-029.6, AC-030.3): the lists filter, inform, and compare from their
// scenes. Real screens, real API, real Postgres.

const { site } = origins;
test.describe.configure({ timeout: 120_000 });

const tagOf = () => randomUUID().slice(0, 8);

async function steroid(request: Parameters<typeof publishProduct>[0], halfLife: string) {
  const item = await publishProduct(request, {
    sealedShelfDays: null, reconstitutedShelfDays: null, halfLife, primaryRoute: 'Oral',
  }, 'supplement');
  const client = await db();
  try {
    await client.query("UPDATE products SET type = 'steroid' WHERE slug = $1", [item.slug]);
  } finally {
    await client.end();
  }
  return item;
}

const card = (page: Page, name: string) => page.locator('[data-design="product-card"]')
  .filter({ hasText: name });

test('AC-029.4, AC-029.5, AC-030.3 a band narrows the scene and the cards, and the chosen item joins the comparison', async ({ page, request }) => {
  const short = await steroid(request, '9HR');
  const long = await steroid(request, '10D');
  try {
    await page.goto(`${ptSite(site, '/esteroides')}?q=E2E&via=Oral`);
    await expect(card(page, short.name)).toBeVisible();
    const bands = page.getByRole('navigation', { name: 'Duração' });
    await bands.getByRole('link', { name: /^Mais de 7 dias/u }).click();
    await expect(page).toHaveURL(/faixa=mais-de-uma-semana/u);
    await expect(page).toHaveURL(/q=E2E/u);
    await expect(page).toHaveURL(/via=Oral/u);
    await expect(card(page, long.name)).toBeVisible();
    await expect(card(page, short.name)).toHaveCount(0);
    await expect(bands.getByRole('link', { name: /^Mais de 7 dias/u })).toHaveAttribute('aria-current', 'true');

    await page.goto(`${ptSite(site, '/esteroides')}?q=${encodeURIComponent(long.name)}`);
    await expect(page.getByRole('navigation', { name: 'Duração' })).toHaveCount(0);
    const panel = page.getByTestId('item-panel');
    await expect(async () => {
      await page.getByRole('button', { name: 'Próximo item' }).click();
      await expect(panel).toContainText(long.name, { timeout: 500 });
    }).toPass();
    await expect(panel).toContainText('Meia-vida de 10 dias');
    await expect(panel.locator('dl')).toContainText('Oral');
    await panel.getByRole('button', { name: /Comparar/u }).click();
    await expect(panel.getByRole('button', { name: /^Comparando/u })).toHaveAttribute('aria-pressed', 'true');
    await panel.getByRole('link', { name: 'Abrir ficha' }).click();
    await expect(page).toHaveURL(new RegExp(`${ptPublicPath(`/esteroides/${long.slug}`)}$`, 'u'));
    const hero = page.locator('[data-sheet-hero="steroid"]');
    await expect(hero.getByRole('heading', { level: 1 })).toHaveText(long.name);
    await expect(hero.locator('[data-sheet-opening="steroid"]')).toBeVisible();
  } finally {
    await short.archive();
    await long.archive();
  }
});

test('AC-029.6, AC-030.3 food cards read the published 100 g, and the opening ranks the result', async ({ page }) => {
  const tag = tagOf();
  const nutrients = (protein: number, carbohydrate: number, fat: number, calories: number) => ({
    protein, carbohydrate, fat, calories,
  });
  const client = await db();
  const ids: string[] = [];
  try {
    ids.push(await seedFood(client, { namePt: `Magro ${tag}`, category: 'Carnes', nutrients: nutrients(25, 0, 0, 100) }));
    ids.push(await seedFood(client, { namePt: `Forte ${tag}`, category: 'Carnes', nutrients: nutrients(40, 0, 10, 250) }));
    ids.push(await seedFood(client, { namePt: `Meio ${tag}`, category: 'Carnes', nutrients: nutrients(30, 0, 5, 165) }));
    ids.push(await seedFood(client, { namePt: `Incompleto ${tag}`, category: 'Carnes', nutrients: { calories: 5 } }));
    await withLaunchState(false, async () => {
      await page.goto(`${ptSite(site, '/alimentos')}?q=${tag}`);
      const cards = page.locator('[data-design="food-card"]');
      const lean = cards.filter({ hasText: `Magro ${tag}` });
      await expect(lean.locator('[data-macro="protein"]')).toHaveText('25 g');
      await expect(lean).toContainText('100% da energia');
      await expect(lean.getByTestId('energy-note')).toContainText('calculada');
      await expect(lean.getByTestId('food-density')).toContainText('25 g');
      await expect(lean.getByTestId('food-rank')).toBeVisible();
      await expect(cards.filter({ hasText: `Incompleto ${tag}` }).locator('[data-macro]')).toHaveCount(0);

      const board = page.getByTestId('food-board');
      const first = board.getByRole('listitem').first();
      await expect(first).toContainText(`Forte ${tag}`);
      // No food of this result has carbohydrate, so no such ranking is offered.
      await expect(board.getByRole('button', { name: 'Mais carboidrato' })).toHaveCount(0);
      await expect(async () => {
        await board.getByRole('button', { name: 'Menos kcal' }).click();
        await expect(first).toContainText(`Magro ${tag}`, { timeout: 500 });
      }).toPass();
      await expect(board).not.toContainText(`Incompleto ${tag}`);

      const sorts = page.getByRole('navigation', { name: 'Ordenar por' });
      await sorts.getByRole('link', { name: 'Mais proteína' }).click();
      await expect(page).toHaveURL(/ordem=proteina/u);
      await expect(cards.first()).toContainText(`Forte ${tag}`);
      await expect(cards.last()).toContainText(`Incompleto ${tag}`);

      await board.getByRole('button', { name: new RegExp(`Forte ${tag}`, 'u') }).click();
      await board.getByRole('link', { name: `Forte ${tag}` }).click();
      await expect(page).toHaveURL(new RegExp(`${ptPublicPath(`/alimentos/${ids[1]}`)}$`, 'u'));
      const hero = page.locator('[data-sheet-hero="food"]');
      await expect(hero.getByRole('heading', { level: 1 })).toHaveText(`Forte ${tag}`);
      await expect(hero.locator('[data-sheet-opening="food"]')).toBeVisible();
    });
  } finally {
    await client.query('DELETE FROM foods WHERE id = ANY($1)', [ids]);
    await client.end();
  }
});

/** Steps with the buttons of the scene until the panel names the item. */
async function reach(page: Page, name: string) {
  const panel = page.getByTestId('item-panel');
  await expect(async () => {
    if (await panel.count() && (await panel.innerText()).includes(name)) return;
    await page.getByRole('button', { name: 'Próximo item' }).click({ timeout: 1_000 });
    await expect(panel).toContainText(name, { timeout: 500 });
  }).toPass({ intervals: [100], timeout: 60_000 });
  return panel;
}

test('AC-029.4, AC-029.5 the stack list filters by its published weeks and keeps the search', async ({ page }) => {
  const tag = tagOf();
  const client = await db();
  const slugs: string[] = [];
  const seed = async (name: string, weekTo: number) => {
    const id = randomUUID();
    const slug = `${name.toLowerCase()}-${tag}`;
    slugs.push(slug);
    await client.query(
      'INSERT INTO stacks (id, slug, name, summary) VALUES ($1, $2, $3, $4)',
      [id, slug, `${name} ${tag}`, 'Resumo.'],
    );
    await client.query(
      `INSERT INTO stack_members
         (id, stack_id, position, compound_slug, compound_name, week_from, week_to, span,
          dose_min, dose_max, unit)
       VALUES ($1, $2, 0, $3, 'Membro', 1, $4, 'week', 1, 1, 'mg')`,
      [randomUUID(), id, `membro-${tag}`, weekTo],
    );
  };
  try {
    await seed('Curto', 6);
    await seed('Longo', 24);
    await page.goto(`${ptSite(site, '/stacks')}?q=${tag}`);
    await expect(page.getByTestId('figure-list')).toHaveAttribute('data-figures', '2');
    await page.getByRole('navigation', { name: 'Duração' }).getByRole('link', { name: /^Mais de 16/u }).click();
    await expect(page).toHaveURL(/faixa=mais-de-16-semanas/u);
    await expect(page).toHaveURL(new RegExp(`q=${tag}`, 'u'));
    await expect(page.getByTestId('figure-list')).toHaveAttribute('data-figures', '1');
    const results = page.getByRole('region', { name: 'Resultados' });
    await expect(results.getByRole('link', { name: new RegExp(`Longo ${tag}`, 'u') })).toBeVisible();
    await expect(results).not.toContainText(`Curto ${tag}`);
    const panel = await reach(page, `Longo ${tag}`);
    await expect(panel).toContainText('Semanas 1–24');
    await expect(panel.locator('dl')).toContainText('Compostos');
    await panel.getByRole('link', { name: 'Abrir ficha' }).click();
    await expect(page).toHaveURL(new RegExp(`/stacks/longo-${tag}$`, 'u'));
  } finally {
    await client.query('DELETE FROM stacks WHERE slug = ANY($1)', [slugs]);
    await client.end();
  }
});

test('AC-029.4, AC-029.5 the program list filters by its published training days', async ({ page }) => {
  const tag = tagOf();
  const client = await db();
  const ids: string[] = [];
  const day = (label: string, setCount: number) => ({
    label,
    lines: [{
      exerciseName: `Levantamento ${tag}`, setCount, repLow: 5, repHigh: 5,
    }],
  });
  try {
    // Seven days: no other suite publishes a program as long.
    ids.push(await seedProgram(client, {
      title: `Semana cheia ${tag}`,
      days: Array.from({ length: 7 }, (_, at) => day(`Dia ${at + 1}`, at < 6 ? 3 : 6)),
    }));
    ids.push(await seedProgram(client, { title: `Um dia ${tag}`, days: [day('Único', 4)] }));
    await withLaunchState(false, async () => {
      await page.goto(`${ptSite(site, '/programas')}`);
      await page.getByRole('navigation', { name: 'Dias de treino' }).getByRole('link', { name: /^7 dias/u }).click();
      await expect(page).toHaveURL(/faixa=7-dias/u);
      const cards = page.locator('main ul');
      await expect(cards.getByRole('link', { name: new RegExp(`Semana cheia ${tag}`, 'u') })).toBeVisible();
      await expect(page.locator('main')).not.toContainText(`Um dia ${tag}`);
      const panel = await reach(page, `Semana cheia ${tag}`);
      await expect(panel.locator('dl')).toContainText('24');
      await expect(panel.locator('dl')).toContainText('3,4 séries');
      await panel.getByRole('link', { name: 'Abrir ficha' }).click();
      await expect(page).toHaveURL(new RegExp(`${ptPublicPath(`/programas/${ids[0]}`)}$`, 'u'));
    });
  } finally {
    await client.query('DELETE FROM programs WHERE id = ANY($1)', [ids]);
    await client.end();
  }
});
