import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { seedFood } from './nutrition-support';
import { ptPublicPath, ptSite } from './origins';
import {
  db, seedExercise, seedProgram, site, withLaunchState, type Db,
} from './training-support';

// XNU-179 (005/FR-028, FR-029, FR-030): stacks, foods, exercises, and programs draw the published
// weeks, macronutrients, muscles, and sets. Real screens, real API, real Postgres.

test.describe.configure({ timeout: 120_000 });

const tagOf = () => randomUUID().slice(0, 8);

async function withDb<T>(work: (client: Db) => Promise<T>): Promise<T> {
  const client = await db();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

/** Opens a page and waits until React answers on it; an earlier key press would be lost. */
async function open(page: Page, path: string, control: string) {
  await page.goto(ptSite(site, path));
  await expect.poll(() => page.locator(control).first().evaluate((node) => Object.keys(node)
    .some((key) => key.startsWith('__reactProps')))).toBe(true);
}

/** How many pixels of the page are outside the screen, to the side. */
const sideways = (page: Page) => page.evaluate(() => (
  document.documentElement.scrollWidth - window.innerWidth
));

type Member = { name: string; from: number | null; to: number | null };

async function seedStack(client: Db, name: string, members: Member[]): Promise<string> {
  const id = randomUUID();
  const slug = name.toLowerCase().replace(/\s+/gu, '-');
  await client.query(
    'INSERT INTO stacks (id, slug, name, summary) VALUES ($1, $2, $3, $4)',
    [id, slug, name, 'Resumo.'],
  );
  await members.reduce<Promise<unknown>>(async (chain, member, position) => {
    await chain;
    return client.query(
      `INSERT INTO stack_members
         (id, stack_id, position, compound_slug, compound_name, week_from, week_to, span,
          dose_min, dose_max, unit)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'week', 777, 777, 'mg')`,
      [randomUUID(), id, position, `${slug}-${position}`, member.name, member.from, member.to],
    );
  }, Promise.resolve());
  return slug;
}

test('AC-028.7, AC-030.1 the week moves the compounds of a stack in and out of its tower', async ({ page }) => {
  const tag = tagOf();
  const name = `Torre ${tag}`;
  const steady = Array.from({ length: 7 }, (_, at) => ({ name: `Bloco ${at} ${tag}`, from: at + 1, to: 10 }));
  const slug = await withDb((client) => seedStack(client, name, [
    { name: `Cedo ${tag}`, from: 1, to: 4 },
    { name: `Sempre ${tag}`, from: null, to: null },
    ...steady,
  ]));
  try {
    const tower = page.getByTestId('tower-stage');
    const week = page.getByRole('slider', { name: 'Semana' });
    await open(page, `/stacks/${slug}`, '[data-testid="tower-stage"] input');
    await expect(tower).toHaveAttribute('data-inside', '3');
    await week.focus();
    await page.keyboard.press('End');
    await expect(page.getByTestId('tower-time')).toHaveText('Semana 10 de 10');
    await expect(tower).toHaveAttribute('data-inside', '8');
    await expect(tower.getByText(`Cedo ${tag}`)).toContainText('fora');
    await expect(tower.getByText(`Sempre ${tag}`)).toContainText('dentro');
    await expect(tower).not.toContainText('777');

    // The same stack opens the guide, because its blocks change the most, and leads to its page.
    await open(page, '/guia/stacks', '[data-testid="tower-stage"] input');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Monte semana a semana.');
    const link = page.getByTestId('tower-stage').getByRole('link', { name });
    await expect(async () => {
      if (await link.count()) return;
      await page.getByRole('button', { name: 'Próximo stack' }).click({ timeout: 1_000 });
      await expect(link).toBeVisible({ timeout: 500 });
    }).toPass({ timeout: 30_000 });
    await link.click();
    await expect(page).toHaveURL(new RegExp(`/stacks/${slug}$`, 'u'));

    // The list draws only the towers of its result.
    await page.goto(`${ptSite(site, '/stacks')}?q=${encodeURIComponent(name)}`);
    await expect(page.getByTestId('figure-list')).toHaveAttribute('data-figures', '1');
    expect(await sideways(page)).toBeLessThanOrEqual(0);
  } finally {
    await withDb((client) => client.query('DELETE FROM stacks WHERE slug = $1', [slug]));
  }
});

test('AC-028.8, AC-029.1, AC-030.1 the plate adds the published 100 g, by touch and by drag', async ({ page }) => {
  const tag = tagOf();
  const ids = await withDb(async (client) => [
    await seedFood(client, {
      namePt: `Prato A ${tag}`,
      category: 'Carnes',
      nutrients: {
        calories: 200, protein: 31, carbohydrate: 0, fat: 4,
      },
    }),
    await seedFood(client, {
      namePt: `Prato B ${tag}`,
      category: 'Carnes',
      nutrients: {
        calories: 130, protein: 2.5, carbohydrate: 28, fat: 0,
      },
    }),
    await seedFood(client, {
      namePt: `Prato incompleto ${tag}`, category: 'Carnes', nutrients: { calories: 90, protein: 5 },
    }),
  ]);
  try {
    await withLaunchState(false, async () => {
      await open(page, '/guia/alimentos', '[data-testid="plate-stage"] input');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Monte o prato.');
      const onPlate = page.getByRole('list', { name: 'No prato' });
      const remove = onPlate.getByRole('button', { name: /^Tirar/u });
      await expect(async () => {
        if (await remove.count()) await remove.first().click();
        expect(await remove.count()).toBe(0);
      }).toPass({ intervals: [50] });
      await page.getByRole('searchbox', { name: 'Buscar alimento' }).fill(tag);
      const shelf = page.getByRole('list', { name: 'Alimentos', exact: true });
      await expect(shelf.getByRole('button')).toHaveCount(2);
      await shelf.getByRole('button', { name: `Prato A ${tag}` }).click();
      await shelf.getByRole('button', { name: `Prato B ${tag}` }).dragTo(page.getByTestId('plate'));
      const total = (macro: string) => page.locator(`[data-testid="plate"] [data-macro="${macro}"]`);
      await expect(total('calories')).toHaveText('330');
      await expect(total('protein')).toHaveText('33,5 g');
      await expect(total('carbohydrate')).toHaveText('28 g');
      await onPlate.getByRole('button', { name: `Tirar Prato B ${tag}` }).click();
      await expect(total('protein')).toHaveText('31 g');

      // Each food opens its own page, with its own plate.
      await onPlate.getByRole('link', { name: `Prato A ${tag}` }).click();
      await expect(page).toHaveURL(new RegExp(`${ptPublicPath(`/alimentos/${ids[0]}`)}$`, 'u'));
      await expect(page.locator('[data-sheet-hero="food"] [data-macro="protein"]')).toHaveText('31 g');
      await page.goto(`${ptSite(site, '/alimentos')}/${ids[2]}`);
      await expect(page.locator('[data-sheet-opening]')).toHaveCount(0);

      // The group control keeps the search when it narrows the result.
      await page.goto(`${ptSite(site, '/alimentos')}?q=${encodeURIComponent(tag)}`);
      const group = page.locator('[data-food-control="Grupo"]');
      await group.getByRole('textbox', { name: 'Grupo' }).fill('Carnes');
      await group.getByRole('link', { name: 'Carnes' }).click();
      await expect(page).toHaveURL(/categoria=Carnes/u);
      await expect(page).toHaveURL(new RegExp(`q=${tag}`, 'u'));
    });
  } finally {
    await withDb((client) => client.query('DELETE FROM foods WHERE id = ANY($1)', [ids]));
  }
});

test('AC-028.1, AC-028.9, AC-030.1 the body lights the published muscle until the launch asks for proof', async ({ page }) => {
  const tag = tagOf();
  const name = `Guia peito ${tag}`;
  await withDb(async (client) => {
    await seedExercise(client, { name, muscle: 'peito' });
    await client.query("UPDATE library_exercises SET equipment = 'barbell' WHERE name = $1", [name]);
  });
  const body = page.getByTestId('body-stage');
  try {
    await withLaunchState(false, async () => {
      await open(page, '/guia/exercicios', '[data-testid="body-stage"] button');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Toque no músculo.');
      expect(await page.content()).toContain('noindex');
      const chest = body.getByRole('button', { name: /^Peito/u });
      await chest.focus();
      await page.keyboard.press('Enter');
      await expect(body).toHaveAttribute('data-muscle', 'chest');
      const link = page.getByTestId('body-exercises').getByRole('link', { name });
      await expect(link).toContainText('Barra');
      await link.click();
      await expect(page.getByTestId('sheet-muscle')).toHaveText('Peito');

      await open(page, '/exercicios', '[data-testid="body-stage"] button');
      await body.getByRole('button', { name: /^Peito/u }).click();
      await expect(page.locator('#musculo-chest h2')).toBeInViewport();
      await expect(page.locator('#musculo-chest').getByRole('link', { name })).toBeVisible();
      const xml = await (await page.request.get(`${site}/sitemap.xml`)).text();
      expect(xml).not.toContain('/guia/exercicios');
    });
    await withLaunchState(true, async () => {
      // Nobody confirmed the muscle: the exercise stays in the list, without it.
      await page.goto(`${ptSite(site, '/exercicios')}`);
      const other = page.locator('#musculo-outros').getByRole('link', { name });
      await expect(other).toBeVisible();
      await expect(other).not.toContainText('Barra');
    });
  } finally {
    await withDb((client) => client.query('DELETE FROM library_exercises WHERE name = $1', [name]));
  }
});

test('AC-028.1, AC-029.1, AC-030.1 the bar takes one plate for each published set of the day', async ({ page }) => {
  const tag = tagOf();
  const title = `Barra ${tag}`;
  const line = {
    exerciseName: `Levantamento ${tag}`, repLow: 5, repHigh: 5, restSeconds: 90,
  };
  const id = await withDb((client) => seedProgram(client, {
    title,
    days: [
      { label: `Pesado ${tag}`, lines: [{ ...line, setCount: 18 }, { ...line, setCount: 12 }] },
      { label: `Leve ${tag}`, lines: [{ ...line, setCount: 9 }] },
    ],
  }));
  try {
    await withLaunchState(false, async () => {
      await open(page, '/guia/programas', '[data-testid="bar-stage"] button');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Carregue a barra.');
      const bar = page.getByTestId('bar-stage');
      const program = bar.getByRole('button', { name: title });
      if (await program.count()) await program.click();
      await expect(bar).toHaveAttribute('data-sets', '30');
      await bar.getByRole('button', { name: `Leve ${tag}` }).click();
      await expect(page.getByTestId('bar-sets')).toHaveText('9 séries');
      await expect(bar).toContainText('1 min 30 s de descanso');
      await bar.getByRole('link', { name: title }).click();
      await expect(page).toHaveURL(new RegExp(`${ptPublicPath(`/programas/${id}`)}$`, 'u'));
      await expect(page.locator('[data-sheet-opening="program"] [data-testid="bar-stage"]'))
        .toHaveAttribute('data-sets', '30');
      await page.goto(`${ptSite(site, '/programas')}`);
      await expect(page.locator(`main ul a[href="${ptPublicPath(`/programas/${id}`)}"]`)).toContainText('2 dias · 39 séries');
    });
  } finally {
    await withDb((client) => client.query('DELETE FROM programs WHERE id = $1', [id]));
  }
});

test('AC-028.4, AC-030.2 the four guides show the notice and fit a narrow screen', async ({ page }) => {
  const tag = tagOf();
  // XNU-353, 005/T-043a. The top five must include a long name even on an empty shard.
  const foodName = `Proteína isolada de ervilha sabor baunilha ${tag}`;
  const made = await withDb(async (client) => ({
    stack: await seedStack(client, `Estreita ${tag}`, [
      { name: `Um ${tag}`, from: 1, to: 2 }, { name: `Dois ${tag}`, from: 2, to: 3 },
    ]),
    food: await seedFood(client, {
      namePt: foodName,
      nutrients: {
        calories: 401, protein: 97, carbohydrate: 1, fat: 1,
      },
    }),
    exercise: await seedExercise(client, { name: `Estreito ${tag}`, muscle: 'costas' }),
    program: await seedProgram(client, {
      title: `Estreito ${tag}`,
      days: [{
        label: 'A',
        lines: [{
          exerciseName: 'x', setCount: 3, repLow: 5, repHigh: 8,
        }],
      }],
    }),
  }));
  await page.setViewportSize({ width: 390, height: 844 });
  try {
    await withLaunchState(false, async () => {
      await ['/guia/stacks', '/guia/alimentos', '/guia/exercicios', '/guia/programas',
        '/stacks', '/alimentos', '/exercicios', '/programas', `/stacks/${made.stack}`,
      ].reduce<Promise<void>>(async (chain, path) => {
        await chain;
        await page.goto(ptSite(site, path));
        await expect(page.getByText('Conteúdo informativo.')).toHaveCount(0);
        if (path === '/guia/alimentos') {
          const row = page.locator(`[aria-labelledby="podio"] a[href="${ptPublicPath(`/alimentos/${made.food}`)}"]`)
            .filter({ hasText: '97 g' });
          const label = row.getByText(foodName, { exact: true });
          await expect(label).toBeVisible();
          const overflow = await label.evaluate((node) => node.scrollWidth - node.clientWidth);
          expect(overflow).toBeLessThanOrEqual(0);
          await expect(row.getByText('97 g', { exact: true })).toBeVisible();
        }
        expect(await sideways(page), path).toBeLessThanOrEqual(0);
      }, Promise.resolve());
    });
  } finally {
    await withDb(async (client) => {
      await client.query('DELETE FROM stacks WHERE slug = $1', [made.stack]);
      await client.query('DELETE FROM foods WHERE id = $1', [made.food]);
      await client.query('DELETE FROM library_exercises WHERE id = $1', [made.exercise]);
      await client.query('DELETE FROM programs WHERE id = $1', [made.program]);
    });
  }
});
