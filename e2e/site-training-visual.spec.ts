import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { ptSite } from './origins';
import {
  db, resetAttempts, seedExercise, seedProgram, site, withLaunchState,
} from './training-support';

// Training pages visual wave: glyphs, auto-fit value strip, honest footer entries, and the
// single footer health notice — on top of the launch-switch behavior covered by
// training-public.spec.ts (007/FR-009). Real screens, real API, real Postgres. Tests that
// assert launch-off rendering hold the switch through withLaunchState: CI runs parallel
// workers and an unlocked flip from another spec can land in the middle of a page load.

test.beforeEach(async () => {
  const client = await db();
  try {
    await resetAttempts(client);
  } finally {
    await client.end();
  }
});

test('007/AC-015.1 the footer opens the real training catalogs without Em breve badges', async ({ page }) => {
  test.setTimeout(120_000);
  // Keep the plural headings independent of the other files assigned to this slice.
  await withLaunchState(false, async () => {
    const client = await db();
    try {
      const addEntry = async () => {
        const name = `Footer ${randomUUID()}`;
        await seedExercise(client, { name });
        await seedProgram(client, {
          title: name,
          days: [{
            label: 'Dia A',
            lines: [{
              exerciseName: name, setCount: 3, repLow: 6, repHigh: 8,
            }],
          }],
        });
      };
      await addEntry();
      await addEntry();
    } finally {
      await client.end();
    }

    await page.goto(ptSite(site, '/'));
    const footer = page.locator('footer');
    await expect(footer.getByRole('link', { name: 'Exercícios' })).toBeVisible();
    await expect(footer.getByRole('link', { name: 'Programas' })).toBeVisible();
    // Only Afiliados remains on the honest coming-soon list (Sobre is a real page since XNU-53,
    // 005/FR-015); Notícias is a real page once a news item is published and stays out of the
    // footer while none is (005/FR-002).
    await expect(footer.getByText('Em breve')).toHaveCount(1);

    await footer.getByRole('link', { name: 'Exercícios' }).click();
    await expect(page).toHaveURL(/\/pt\/exercises$/u, { timeout: 30_000 });
    await expect(page.getByRole('heading', { level: 1, name: 'Exercícios' })).toBeVisible();
    await page.goto(ptSite(site, '/'));
    await page.locator('footer').getByRole('link', { name: 'Programas' }).click();
    await expect(page).toHaveURL(/\/pt\/programs$/u);
    await expect(page.getByRole('heading', { level: 1, name: 'Programas' })).toBeVisible();
  });
});

test('the exercise page renders its glyph, labeled values, and a single health notice', async ({ page }) => {
  test.setTimeout(120_000);
  await withLaunchState(false, async () => {
    const name = `E2E Visual ${randomUUID().slice(0, 8)}`;
    const client = await db();
    try {
      await seedExercise(client, { name });
      await client.query(
        'UPDATE library_exercises SET primary_muscle = $2, conflicting_muscle = $3 WHERE name = $1',
        [name, 'costas', 'peito'],
      );
    } finally {
      await client.end();
    }

    const normalized = name.toLowerCase().replace(/-/gu, ' ').replace(/\s+/gu, ' ');
    const response = await page.goto(`${ptSite(site, '/exercicios')}/${encodeURIComponent(normalized)}`);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    await expect(page.getByText('em conflito')).toBeVisible();

    // The value strip tiles to its cells with no stretched empty track.
    const strip = page.getByTestId('value-list');
    await expect(strip).toBeVisible();
    const metrics = await strip.evaluate((dl) => {
      const cells = [...dl.children].map((cell) => cell.getBoundingClientRect().width);
      return {
        covered: cells.reduce((sum, width) => sum + width, 0),
        stripWidth: dl.getBoundingClientRect().width,
      };
    });
    expect(metrics.covered / metrics.stripWidth).toBeGreaterThan(0.98);

    // The footer carries the only health notice; the page body does not duplicate it.
    await expect(page.locator('footer').getByText('Nenhuma faixa de dose descrita no catálogo é uma dose para você.')).toHaveCount(1);
    await expect(page.locator('main').getByText('não prescreve nem substitui orientação médica')).toHaveCount(0);
  });
});

test('the program page shows structure cards and a designed placeholder without them', async ({ page }) => {
  test.setTimeout(120_000);
  await withLaunchState(false, async () => {
    const client = await db();
    let withDays = '';
    let empty = '';
    try {
      withDays = await seedProgram(client, {
        title: `Visual completo ${randomUUID().slice(0, 8)}`,
        days: [{
          label: 'Dia A',
          lines: [{
            exerciseName: 'Supino', setCount: 3, repLow: 6, repHigh: 8,
          }],
        }],
      });
      empty = await seedProgram(client, {
        title: `Visual vazio ${randomUUID().slice(0, 8)}`,
        days: [],
      });
    } finally {
      await client.end();
    }

    await page.goto(`${ptSite(site, '/programas')}/${withDays}`);
    await expect(page.getByRole('heading', { name: 'Dia A' })).toBeVisible();
    await expect(page.getByText('3 séries de 6–8 repetições')).toBeVisible();
    await expect(page.getByTestId('estrutura-vazia')).toHaveCount(0);

    await page.goto(`${ptSite(site, '/programas')}/${empty}`);
    await expect(page.getByTestId('estrutura-vazia')).toBeVisible();
    await expect(page.getByText('Estrutura em preparação')).toBeVisible();
  });
});

test('the exercise page fits a 390px viewport without horizontal overflow', async ({ page }) => {
  test.setTimeout(120_000);
  await withLaunchState(false, async () => {
    const name = `E2E Mobile Nome Comprido ${randomUUID().slice(0, 8)}`;
    const client = await db();
    try {
      await seedExercise(client, { name, muscle: 'peito' });
    } finally {
      await client.end();
    }
    const normalized = name.toLowerCase().replace(/-/gu, ' ').replace(/\s+/gu, ' ');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${ptSite(site, '/exercicios')}/${encodeURIComponent(normalized)}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const dimensions = await page.evaluate(() => ({
      documentWidth: document.documentElement.scrollWidth,
      viewportWidth: document.documentElement.clientWidth,
    }));
    expect(dimensions.documentWidth).toBeLessThanOrEqual(dimensions.viewportWidth);
  });
});
