import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { ptSite } from './origins';
import {
  api, db, seedExercise, seedProgram, site, withLaunchState,
} from './training-support';

// 007/T-118, XNU-164: public training catalogs through real screens, API, and Postgres.
// The launch-dependent tests hold the switch through withLaunchState: CI runs parallel
// workers and an unlocked flip from another spec can land in the middle of a page load.

test('AC-015.1 footer opens real noindex catalogs and their details before launch', async ({ page }) => {
  test.setTimeout(120_000);
  await withLaunchState(false, async () => {
    const suffix = randomUUID().slice(0, 8);
    const exerciseName = `Exercício catálogo ${suffix}`;
    const programTitle = `Programa catálogo ${suffix}`;
    const client = await db();
    let programId = '';
    try {
      await seedExercise(client, { name: exerciseName, muscle: 'peito' });
      programId = await seedProgram(client, { title: programTitle, days: [] });
    } finally {
      await client.end();
    }
    const normalized = exerciseName.toLowerCase();

    await page.goto(ptSite(site, '/'));
    await page.locator('footer').getByRole('link', { name: 'Exercícios' }).click();
    await expect(page).toHaveURL(/\/pt\/exercises$/u, { timeout: 30_000 });
    expect(await page.content()).toContain('noindex');
    // The site runs in dev mode here: a parallel run can trigger a recompile whose full
    // reload cancels the in-flight client navigation, so the click retries until the
    // detail URL commits; the heading assertion itself stays exact.
    await expect(async () => {
      await page.getByRole('link', { name: new RegExp(exerciseName, 'u') }).click();
      await page.waitForURL(new RegExp(`/pt/exercises/${encodeURIComponent(normalized)}$`, 'u'), { timeout: 10_000 });
    }).toPass({ timeout: 60_000 });
    await expect(page.getByRole('heading', { level: 1, name: exerciseName })).toBeVisible();

    await page.goto(ptSite(site, '/'));
    await page.locator('footer').getByRole('link', { name: 'Programas' }).click();
    await expect(page).toHaveURL(/\/pt\/programs$/u, { timeout: 30_000 });
    expect(await page.content()).toContain('noindex');
    await expect(async () => {
      await page.getByRole('link', { name: new RegExp(programTitle, 'u') }).last().click();
      await page.waitForURL(new RegExp(`/pt/programs/${programId}$`, 'u'), { timeout: 10_000 });
    }).toPass({ timeout: 60_000 });
    await expect(page.getByRole('heading', { level: 1, name: programTitle })).toBeVisible();

    const sitemap = await page.request.get(`${site}/sitemap.xml`);
    const xml = await sitemap.text();
    expect(xml).not.toContain('/exercicios</loc>');
    expect(xml).not.toContain('/programas</loc>');
    expect(xml).not.toContain(`/exercicios/${normalized}`);
    expect(xml).not.toContain(`/programas/${programId}`);
  });
});

test('AC-015.2 retired records have no catalog link', async ({ page }) => {
  const suffix = randomUUID().slice(0, 8);
  const exerciseName = `Exercício retirado ${suffix}`;
  const programTitle = `Programa retirado ${suffix}`;
  const client = await db();
  let programId = '';
  try {
    const exerciseId = await seedExercise(client, { name: exerciseName });
    programId = await seedProgram(client, { title: programTitle, days: [] });
    await client.query('UPDATE library_exercises SET retired_at = now() WHERE id = $1', [exerciseId]);
    await client.query('UPDATE programs SET retired_at = now() WHERE id = $1', [programId]);
  } finally {
    await client.end();
  }

  await page.goto(`${ptSite(site, '/exercicios')}`);
  await expect(page.getByText(exerciseName)).toHaveCount(0);
  await page.goto(`${ptSite(site, '/programas')}`);
  await expect(page.getByText(programTitle)).toHaveCount(0);
});

test('AC-015.3 launched catalogs and sitemap include only eligible details', async ({ page }) => {
  test.setTimeout(120_000);
  await withLaunchState(true, async () => {
    const suffix = randomUUID().slice(0, 8);
    const visibleExercise = `Exercício elegível ${suffix}`;
    const additionalExercise = `Exercício sem músculo confirmado ${suffix}`;
    const visibleProgram = `Programa elegível ${suffix}`;
    const hiddenProgram = `Programa não confirmado ${suffix}`;
    const client = await db();
    let visibleProgramId = '';
    let hiddenProgramId = '';
    try {
      await seedExercise(client, { name: visibleExercise, muscle: 'peito', confirmed: true });
      await seedExercise(client, { name: additionalExercise, muscle: 'peito', confirmed: false });
      visibleProgramId = await seedProgram(client, { title: visibleProgram, days: [] });
      hiddenProgramId = await seedProgram(client, { title: hiddenProgram, days: [] });
      await client.query('UPDATE programs SET confirmed_fields = $2 WHERE id = $1', [visibleProgramId, ['title']]);
    } finally {
      await client.end();
    }

    await page.goto(`${ptSite(site, '/exercicios')}`);
    expect(await page.content()).not.toContain('noindex');
    await expect(page.getByText(visibleExercise)).toBeVisible();
    await expect(page.getByText(additionalExercise)).toBeVisible();
    await page.goto(`${ptSite(site, '/programas')}`);
    await expect(page.getByText(visibleProgram)).toBeVisible();
    await expect(page.getByText(hiddenProgram)).toHaveCount(0);

    const xml = await (await page.request.get(`${site}/sitemap.xml`)).text();
    expect(xml).toContain('/pt/exercises</loc>');
    expect(xml).toContain('/pt/programs</loc>');
    expect(xml).toContain(`/pt/programs/${visibleProgramId}`);
    expect(xml).not.toContain(`/pt/programs/${hiddenProgramId}`);
  });
});

test('007/NFR-004 catalog cards fit mobile and desktop without horizontal overflow', async ({ page }, testInfo) => {
  test.setTimeout(60_000);
  const suffix = randomUUID().slice(0, 8);
  const exercise = `Exercício com nome editorial longo ${suffix}`;
  const program = `Programa com nome editorial longo ${suffix}`;
  await test.step('007/database', async () => {
    const client = await db();
    try {
      await seedExercise(client, { name: exercise, muscle: 'peito', confirmed: true });
      const id = await seedProgram(client, { title: program, days: [] });
      await client.query('UPDATE programs SET confirmed_fields = $2 WHERE id = $1', [id, ['title']]);
    } finally {
      await client.end();
    }
  });

  async function measure(target: Page, viewport: 'mobile' | 'desktop') {
    const mobile = viewport === 'mobile';
    const route = mobile ? 'exercicios' : 'programas';
    const card = target.locator('main li a')
      .getByText(mobile ? exercise : program, { exact: true }).first();
    const fits = async () => {
      const sizes = await card.evaluate((label) => {
        const root = document.documentElement;
        const link = label.closest('a');
        return {
          viewport: root.clientWidth,
          content: root.scrollWidth,
          card: link?.getBoundingClientRect().width ?? 0,
        };
      });
      expect(sizes.card).toBeGreaterThan(0);
      expect(sizes.card).toBeLessThanOrEqual(sizes.viewport);
      expect(sizes.content).toBeLessThanOrEqual(sizes.viewport);
    };
    await test.step(`007/${viewport}-navigation`, async () => {
      const size = mobile ? { width: 390, height: 844 } : { width: 1280, height: 900 };
      await target.setViewportSize(size);
      await target.goto(`${ptSite(site, `/${route}`)}`, { waitUntil: 'domcontentloaded' });
    });
    await test.step(`007/${viewport}-ready`, async () => {
      const name = mobile ? /Exercícios?/u : /Programas?/u;
      await expect(target.getByRole('heading', { level: 1, name })).toBeVisible();
      await expect(card).toBeVisible();
      await target.evaluate(async () => { await document.fonts.ready; });
      await fits();
    });
    await test.step(`007/${viewport}-capture`, async () => {
      await target.emulateMedia({ reducedMotion: 'reduce' });
      await target.screenshot({
        path: testInfo.outputPath(`${route}-${viewport}.png`), fullPage: false, animations: 'disabled',
      });
      await fits();
    });
  }

  await measure(page, 'mobile');
  const desktop = await page.context().newPage();
  await measure(desktop, 'desktop');
});

test('AC-015.4 public catalog responses and pages expose only navigation fields', async ({ page, request }) => {
  const suffix = randomUUID().slice(0, 8);
  const title = `Programa seguro ${suffix}`;
  const sourceKey = `source-private-${suffix}`;
  const externalId = `external-private-${suffix}`;
  const client = await db();
  try {
    await seedProgram(client, {
      title, sourceKey, externalId, days: [],
    });
  } finally {
    await client.end();
  }

  const response = await request.get(`${api}/v1/public/programas`);
  expect(response.status()).toBe(200);
  const raw = await response.text();
  expect(raw).not.toContain(sourceKey);
  expect(raw).not.toContain(externalId);
  expect(raw).not.toContain('sourceKey');
  expect(raw).not.toContain('externalId');
  expect(raw).not.toContain('memberId');
  expect(raw).not.toContain('http');

  await page.goto(`${ptSite(site, '/programas')}`);
  const body = await page.content();
  expect(body).not.toContain(sourceKey);
  expect(body).not.toContain(externalId);
  expect(body).not.toContain('sourceKey');
  expect(body).not.toContain('externalId');
});
