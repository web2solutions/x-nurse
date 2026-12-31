import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
// eslint-disable-next-line import/no-relative-packages -- isolated browser workspace source
import { publicFoodListSchema } from '../packages/contracts/src/nutrition';
import EngineeringProcess from '../tools/tooling/engineering-process.mjs';
import confirmOfficeWrite from './office-write';
import {
  chooseFood,
  api, createOperator, db, foodSnapshotFile, importFoods, resetAttempts,
  openFoodFact, seedFood, signInCatalogEditorUi, site, ptSite, withFoodCatalogWrite,
} from './nutrition-support';
import { ptPublicPath } from './origins';
import { withLaunchState } from './training-support';

// 023/FR-003: a catalog food shows the published glycemic index. The public page
// does not return the source. Real import, seed, API, and Postgres.

type SnapshotRow = { sourceId: string; namePt: string; nutrients: Record<string, number | null> };
type IndexRow = { sourceId: string; glycemicIndex: number; source: string };
type GlycemicPair = {
  id: string;
  glycemic_index: string | null;
  glycemic_source: string | null;
};

const catalog = JSON.parse(readFileSync(
  new URL('../tools/seed/data/foods.json', import.meta.url),
  'utf8',
)) as SnapshotRow[];
const indices = JSON.parse(readFileSync(
  new URL('../tools/seed/data/glycemic-indices.json', import.meta.url),
  'utf8',
)) as IndexRow[];

const banana = catalog.find((food) => food.namePt === 'Banana');
const bananaIndex = indices.find((row) => row.sourceId === banana?.sourceId);

function runCommittedFoodSeed(): void {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const compounds = join(mkdtempSync(join(tmpdir(), 'xn-023-gi-')), 'compounds.json');
  writeFileSync(compounds, '[]');
  const seeded = spawnSync(
    process.execPath,
    new EngineeringProcess().cliArguments('tools/seed/src/seed-cli.ts', [
      compounds,
      join(root, 'tools/seed/data/foods.json'),
    ]),
    { cwd: root, env: process.env, encoding: 'utf8' },
  );
  expect(seeded.status, `${seeded.stdout}\n${seeded.stderr}`).toBe(0);
}

// 024/AC-001.1 preserves the original title. Current acceptance follows.
// 023/FR-003 and T-022 show the published banana index and keep supplements separate.
test('023/FR-003 the public banana sheet shows the published glycemic index', async ({
  page, request,
}) => {
  test.setTimeout(300_000);
  if (banana === undefined || bananaIndex === undefined) {
    throw new Error('Banana has no published glycemic index');
  }
  expect(await withFoodCatalogWrite(() => importFoods(foodSnapshotFile([banana])))).toContain('"upserts":1');
  await withFoodCatalogWrite(runCommittedFoodSeed);
  // 023/AC-011.3, AC-012.2. This Chinese entry has a GCMTI identifier.
  await page.goto(`${ptSite(site, '/suplementos')}?q=Ginseng`, {
    waitUntil: 'domcontentloaded', timeout: 180_000,
  });
  await expect(page.locator(`a[href*="${ptPublicPath('/suplementos/panax-ginseng')}"]`).first()).toBeVisible();
  await page.goto(`${ptSite(site, '/suplementos')}/espinheira-santa`, {
    waitUntil: 'domcontentloaded', timeout: 180_000,
  });
  await expect(page.getByText('Maytenus ilicifolia', { exact: true })).toBeVisible();
  await expect(page.getByTestId('product-summary')).toContainText('Comunidade');
  await expect(page.locator('main')).not.toContainText('Farmacopeia Brasileira');
  await withLaunchState(false, async () => {
    const search = await request.get(`${api}/v1/public/alimentos?q=Ginseng`);
    expect(search.status()).toBe(200);
    expect(await search.text()).not.toContain('Ginseng (raiz)');
    await page.goto(`${ptSite(site, '/alimentos')}?q=Ginseng`, {
      waitUntil: 'domcontentloaded', timeout: 180_000,
    });
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('combobox', { name: 'Buscar alimento', exact: true }))
      .toHaveValue('Ginseng', { timeout: 120_000 });
    const cards = page.locator('[data-design="food-card"]');
    await expect(cards.filter({ hasText: 'Ginseng (raiz)' })).toHaveCount(0);
  });
  const client = await db();
  let foodId = '';
  try {
    const found = await client.query<{ food_id: string }>(
      'SELECT food_id FROM food_source_ids WHERE source_id = $1',
      [banana.sourceId],
    );
    foodId = found.rows[0]?.food_id ?? '';
    await client.query(
      `INSERT INTO food_confirmations (food_id, field)
       SELECT $1, 'glycemicIndex'
       WHERE NOT EXISTS (
         SELECT 1 FROM food_confirmations
         WHERE food_id = $1 AND field = 'glycemicIndex'
       )`,
      [foodId],
    );
  } finally {
    await client.end();
  }
  expect(foodId).not.toBe('');

  await withLaunchState(true, async () => {
    const response = await request.get(`${ptSite(site, '/alimentos')}/${foodId}`);
    expect(response.status()).toBe(200);
    const html = await response.text();
    expect(html).toContain('data-testid="food-glycemic"');
    expect(html).toContain('Índice glicêmico');
    expect(html.replace(/<[^>]+>/gu, '')).toContain('Índice glicêmico 51');
    expect(html).not.toContain(bananaIndex.source);
    expect(html).not.toContain('PMC2584181');
    expect(html).not.toContain('Atkinson');

    await page.goto(`${ptSite(site, '/alimentos')}/${foodId}`, {
      waitUntil: 'domcontentloaded', timeout: 180_000,
    });
    await expect(page.getByTestId('food-glycemic')).toHaveText('Índice glicêmico 51');

    await page.goto(`${ptSite(site, '/alimentos')}?q=${encodeURIComponent('Banana')}`, {
      waitUntil: 'domcontentloaded', timeout: 180_000,
    });
    await expect(page.getByRole('combobox', { name: 'Buscar alimento', exact: true }))
      .toHaveValue('Banana', { timeout: 120_000 });
    await expect(page.getByRole('combobox', { name: /^Índice glicêmico/u })).toBeVisible();
    await expect(page.getByTestId('food-glycemic').first()).toContainText('51');
  });
});

test('023/AC-003.1 the glycemic filters stay absent without a published value', async ({
  page, request,
}) => {
  test.setTimeout(120_000);
  await withLaunchState(true, async () => {
    await withFoodCatalogWrite(async (client) => {
      const current = await client.query<GlycemicPair>(
        `SELECT id, glycemic_index, glycemic_source
         FROM foods
         WHERE glycemic_index IS NOT NULL OR glycemic_source IS NOT NULL`,
      );
      // T-031: launch needs a confirmed field independent of the removed index.
      const fixture = await seedFood(client, {
        namePt: `Glycemic-free ${randomUUID()}`,
        category: 'Frutas',
        nutrients: {
          calories: 42, protein: 1, carbohydrate: 8, fat: 0,
        },
        confirmedFields: ['calories', 'protein', 'carbohydrate', 'fat'],
      });
      try {
        await client.query('UPDATE foods SET glycemic_index = NULL, glycemic_source = NULL');
        const listed = await request.get(`${api}/v1/public/alimentos`);
        expect(listed.status()).toBe(200);
        const bank = publicFoodListSchema.parse(await listed.json());
        expect(bank.foods.length).toBeGreaterThan(0);
        expect(bank.foods.find(({ id }) => id === fixture)).toMatchObject({
          id: fixture,
          glycemicIndex: null,
          macros: {
            calories: 42, protein: 1, carbohydrate: 8, fat: 0,
          },
        });
        expect(bank.foods.every(({ glycemicIndex }) => glycemicIndex === null)).toBe(true);
        const opened = await page.goto(`${ptSite(site, '/alimentos')}`);
        expect(opened?.status()).toBe(200);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await expect(page.getByRole('combobox', { name: /^Ordenar por/u })).toBeVisible();
        await expect(page.getByRole('combobox', { name: /^Índice glicêmico/u })).toHaveCount(0);
      } finally {
        try {
          await current.rows.reduce(async (chain, row) => {
            await chain;
            await client.query(
              `UPDATE foods
               SET glycemic_index = $1, glycemic_source = $2
               WHERE id = $3`,
              [row.glycemic_index, row.glycemic_source, row.id],
            );
          }, Promise.resolve());
        } finally {
          const removed = await client.query('DELETE FROM foods WHERE id = $1', [fixture]);
          expect(removed.rowCount).toBe(1);
        }
      }
    });
  });
});

test('023/AC-003.6 the stored WHO cutoffs include 55 and 70, never 56 or 69, for every source rank', async ({
  page, request,
}) => {
  test.setTimeout(300_000);
  const query = `CutoffIg${randomUUID().slice(0, 8)}`;
  const variants = (['table', 'study', 'community'] as const).flatMap((rank) => (
    [55, 56, 69, 70].map((value) => ({
      rank, value, name: `${query} ${rank} ${value}`, source: `private-${query}-${rank}-${value}`,
    }))
  ));
  await withLaunchState(false, async () => {
    await withFoodCatalogWrite(async (client) => {
      const ids = new Map<string, string>();
      try {
        await variants.reduce(async (previous, variant) => {
          await previous;
          const id = await seedFood(client, {
            namePt: variant.name,
            nutrients: { calories: 42 },
            confirmedFields: ['calories'],
          });
          ids.set(variant.name, id);
          await client.query(
            `UPDATE foods
             SET glycemic_index = $2, glycemic_rank = $3, glycemic_source = $4
             WHERE id = $1`,
            [id, variant.value, variant.rank, variant.source],
          );
        }, Promise.resolve());

        const stored = await client.query<{
          id: string; glycemic_index: string; glycemic_rank: string; glycemic_source: string;
        }>(
          `SELECT id, glycemic_index, glycemic_rank, glycemic_source
           FROM foods WHERE id = ANY($1) ORDER BY name_pt`,
          [[...ids.values()]],
        );
        expect(stored.rows).toHaveLength(12);
        variants.forEach((variant) => {
          expect(stored.rows.find(({ id }) => id === ids.get(variant.name))).toMatchObject({
            glycemic_index: String(variant.value),
            glycemic_rank: variant.rank,
            glycemic_source: variant.source,
          });
        });

        const response = await request.get(`${api}/v1/public/alimentos?q=${query}`);
        expect(response.status()).toBe(200);
        const bank = publicFoodListSchema.parse(await response.json());
        expect(bank.foods.filter(({ namePt }) => namePt?.startsWith(query))).toHaveLength(12);
        variants.forEach((variant) => {
          expect(bank.foods.find(({ id }) => id === ids.get(variant.name))).toMatchObject({
            glycemicIndex: variant.value,
            glycemicCommunity: variant.rank === 'community',
          });
        });
        expect(await response.text()).not.toContain(`private-${query}`);

        await page.goto(`${ptSite(site, '/alimentos')}?q=${query}&mostrar=48`, {
          waitUntil: 'domcontentloaded', timeout: 180_000,
        });
        const cards = page.locator('[data-design="food-card"]');
        // The static first paint can precede React catching up with this test's address.
        await expect(page.getByRole('combobox', { name: 'Buscar alimento', exact: true }))
          .toHaveValue(query, { timeout: 120_000 });
        await expect(cards).toHaveCount(12);
        await expect(cards.getByText('Comunidade', { exact: true })).toHaveCount(4);
        expect(await page.content()).not.toContain(`private-${query}`);

        await chooseFood(page, 'Índice glicêmico', /^Baixo \(até 55\)/u, /glicemia=baixo/u);
        await expect(cards).toHaveCount(3);
        await expect(cards.getByText('Comunidade', { exact: true })).toHaveCount(1);
        await Promise.all(variants.map((variant) => (
          expect(cards.filter({ hasText: variant.name })).toHaveCount(variant.value === 55 ? 1 : 0)
        )));

        await chooseFood(page, 'Índice glicêmico', /^Alto \(70 ou mais\)/u, /glicemia=alto/u);
        await expect(cards).toHaveCount(3);
        await expect(cards.getByText('Comunidade', { exact: true })).toHaveCount(1);
        await Promise.all(variants.map((variant) => (
          expect(cards.filter({ hasText: variant.name })).toHaveCount(variant.value === 70 ? 1 : 0)
        )));
      } finally {
        await client.query('DELETE FROM foods WHERE id = ANY($1)', [[...ids.values()]]);
      }
    });
  });
});

test('003/FR-031, 008/T-124, 023/T-021 an editor chooses one of two identical values across replay', async ({
  page, request,
}) => {
  test.setTimeout(300_000);
  const sourceId = randomUUID();
  const name = `Índice de teste ${sourceId.slice(0, 8)}`;
  await withLaunchState(true, async () => {
    await withFoodCatalogWrite(async (client) => {
      await resetAttempts(client);
      const file = foodSnapshotFile([{ ...banana, sourceId, namePt: name }]);
      expect(importFoods(file)).toContain('"upserts":1');
      const found = await client.query<{ food_id: string }>(
        'SELECT food_id FROM food_source_ids WHERE source_id = $1',
        [sourceId],
      );
      const id = found.rows[0]!.food_id;
      const reports = [
        { val: 47, rank: 'community', source: 'test-source-A' },
        { val: 47, rank: 'community', source: 'test-source-B' },
        { val: 52, rank: 'community', source: 'test-source-C' },
      ];
      const importIndices = (rows: typeof reports) => client.query(
        'SELECT resolve_food_index($1::uuid, ARRAY[$1::uuid], $2::jsonb)',
        [id, JSON.stringify(rows)],
      );
      try {
        await client.query(
          "INSERT INTO food_confirmations (food_id, field) VALUES ($1, 'calories')",
          [id],
        );
        await importIndices(reports);
        await page.goto(`${ptSite(site, '/alimentos')}/${id}`, {
          waitUntil: 'domcontentloaded', timeout: 180_000,
        });
        await expect(page.getByTestId('food-glycemic')).toHaveCount(0);
        await importIndices([{ val: 88, rank: 'table', source: 'test-source-D' }]);
        await signInCatalogEditorUi(page, createOperator('catalog editor'));
        await page.getByRole('searchbox').fill(name);
        await openFoodFact(page, id, 'Índice glicêmico');
        const choices = page.getByTestId('glycemic-options');
        const row = (letter: string) => choices.getByRole('listitem').filter({
          hasText: `test-source-${letter}`,
        });
        await expect(choices).toContainText('As fontes divergem');
        await expect(choices.getByRole('button')).toHaveCount(3);
        await expect(row('D')).toContainText('Tabela publicada');
        await expect(row('D').getByRole('button')).toHaveCount(0);
        const keys = await Promise.all(reports.map(async (report) => {
          const item = choices.getByRole('listitem').filter({ hasText: report.source });
          await expect(item).toContainText('Comunidade');
          await expect(item.getByRole('button')).toHaveAccessibleName(
            new RegExp(`Confirmar ${report.val}.*${report.source}`, 'u'),
          );
          await expect(item.locator('time')).toHaveAttribute('datetime', /^\d{4}-\d{2}-\d{2}T/u);
          const key = await item.locator('code').innerText();
          expect(key).toMatch(/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/iu);
          return key;
        }));
        expect(new Set(keys).size).toBe(3);
        const response = page.waitForResponse((res) => res.url().endsWith(`/foods/${id}/confirm`));
        await row('B').getByRole('button').click();
        await confirmOfficeWrite(page);
        const confirmed = await response;
        expect(confirmed.ok()).toBe(true);
        expect(confirmed.request().postDataJSON()).toMatchObject({
          glycemic: { rank: 'community', value: 47, sourceKey: keys[1] },
        });
        await expect(row('B')).toContainText('confirmado');
        await expect(choices.getByRole('button')).toHaveCount(0);
        await importIndices(reports);
        await importIndices([{ val: 92, rank: 'table', source: 'test-source-E' }]);
        await openFoodFact(page, id, 'Índice glicêmico');
        await expect(choices.getByRole('listitem')).toHaveCount(5);
        await expect(choices.getByRole('button')).toHaveCount(0);
        await expect(choices.getByText('confirmado', { exact: true })).toHaveCount(1);
        await expect(row('B')).toContainText('confirmado');
        await Promise.all(['A', 'C', 'D', 'E'].map((letter) => expect(row(letter)).toContainText('não escolhida')));
        await Promise.all(keys.map((key, index) => expect(
          choices.getByTestId(`glycemic-source-${key}`),
        ).toContainText(reports[index]!.source)));
        const persisted = await client.query<{ glycemic_source: string }>('SELECT glycemic_source FROM foods WHERE id = $1', [id]);
        expect(persisted.rows[0]?.glycemic_source).toBe('test-source-B');
        await page.goto(`${ptSite(site, '/alimentos')}/${id}`, {
          waitUntil: 'domcontentloaded', timeout: 180_000,
        });
        await expect(page.getByTestId('food-glycemic')).toContainText('47');
        await expect(page.getByTestId('food-glycemic')).toContainText('Comunidade');
        const detail = await request.get(`${api}/v1/public/alimentos/${id}`);
        expect(await detail.json()).toMatchObject({ glycemicIndex: 47, glycemicCommunity: true });
        const listing = await request.get(`${api}/v1/public/alimentos?q=${encodeURIComponent(name)}`);
        expect(listing.ok()).toBe(true);
        const html = await page.content();
        await page.goto(`${ptSite(site, '/alimentos')}?q=${encodeURIComponent(name)}`, {
          waitUntil: 'domcontentloaded', timeout: 180_000,
        });
        await expect(page.getByRole('combobox', { name: 'Buscar alimento', exact: true }))
          .toHaveValue(name, { timeout: 120_000 });
        await expect(page.getByTestId('food-glycemic')).toContainText('Comunidade');
        [html, await page.content(), await detail.text(), await listing.text()].forEach((body) => {
          expect(body).not.toContain('test-source-');
          expect(body).not.toContain('glycemicOptions');
          keys.forEach((key) => expect(body).not.toContain(key));
        });
        await chooseFood(page, 'Índice glicêmico', /^Baixo/u, /glicemia=baixo/u);
        await expect(page.getByText(name, { exact: true }).first()).toBeVisible();
      } finally {
        await client.query('DELETE FROM foods WHERE id = $1', [id]);
      }
    });
  });
});

test('008/T-124 and 023/AC-003.10, AC-003.13 filters and sheets use only confirmed indices', async ({
  page, request,
}) => {
  test.setTimeout(300_000);
  const query = `TesteIg${randomUUID().slice(0, 8)}`;
  const variants = [
    { rank: 'community', value: 49 },
    { rank: 'table', value: 77 },
    { rank: 'study', value: 52 },
  ].flatMap((row) => [false, true].map((confirmed) => ({
    ...row, confirmed, name: `${query} ${row.rank} ${confirmed ? 'aceito' : 'pendente'}`,
  })));
  await withLaunchState(true, async () => {
    await withFoodCatalogWrite(async (client) => {
      const ids = new Map<string, string>();
      try {
        await variants.reduce(async (previous, variant) => {
          await previous;
          const id = await seedFood(client, {
            namePt: variant.name,
            nutrients: { calories: 156 },
            confirmedFields: variant.confirmed ? ['calories', 'glycemicIndex'] : ['calories'],
          });
          ids.set(variant.name, id);
          await client.query(
            'UPDATE foods SET glycemic_index = $2, glycemic_rank = $3, glycemic_source = $4 WHERE id = $1',
            [id, variant.value, variant.rank, 'private-gi-source'],
          );
        }, Promise.resolve());
        const url = `${ptSite(site, '/alimentos')}?q=${query}`;
        const cards = page.locator('[data-design="food-card"]');
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 180_000 });
        await expect(page.getByRole('combobox', { name: 'Buscar alimento', exact: true }))
          .toHaveValue(query, { timeout: 120_000 });
        await expect(cards).toHaveCount(6);
        await expect(cards.getByTestId('food-glycemic')).toHaveCount(3);
        await expect(cards.getByText('Comunidade', { exact: true })).toHaveCount(1);
        await chooseFood(page, 'Índice glicêmico', /^Baixo/u, /glicemia=baixo/u);
        await expect(cards).toHaveCount(2);
        await expect(cards.filter({ hasText: 'pendente' })).toHaveCount(0);
        await chooseFood(page, 'Índice glicêmico', /^Alto/u, /glicemia=alto/u);
        await expect(cards).toHaveCount(1);
        await expect(cards.first()).toContainText('table aceito');
        const response = await request.get(`${api}/v1/public/alimentos?q=${query}`);
        expect(await response.text()).not.toContain('private-gi-source');
        await variants.reduce(async (previous, variant) => {
          await previous;
          await page.goto(`${ptSite(site, '/alimentos')}/${ids.get(variant.name)}`, {
            waitUntil: 'domcontentloaded', timeout: 180_000,
          });
          await expect(page.getByRole('heading', { level: 1 })).toContainText(variant.name);
          const fact = page.getByTestId('food-glycemic');
          if (!variant.confirmed) {
            await expect(fact).toHaveCount(0);
          } else {
            await expect(fact).toContainText(String(variant.value));
            await expect(fact.getByText('Comunidade')).toHaveCount(variant.rank === 'community' ? 1 : 0);
          }
        }, Promise.resolve());
      } finally {
        await client.query('DELETE FROM foods WHERE id = ANY($1)', [[...ids.values()]]);
      }
    });
  });
});
