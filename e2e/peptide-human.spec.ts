import { expect, test } from '@playwright/test';
import type { BodyTimelineDocument } from '@x-nurse/contracts';
import { origins } from './origins';
import { publishProduct } from './support';
import { db } from './training-support';

const words = (text: string) => ({ pt: text, en: text });

test('005/AC-057.2, T-075: both hand cameras render the hand in all five poses', async ({ page, request }) => {
  test.setTimeout(180_000);
  const product = await publishProduct(request, {
    sealedShelfDays: null, reconstitutedShelfDays: 28,
  });
  const client = await db();
  try {
    const stored = await client.query('SELECT slug FROM products WHERE slug = $1', [product.slug]);
    expect(stored.rows).toHaveLength(1);
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const category = `cat-${product.slug.replace(/^e2e-/u, '')}`;
    await page.goto(`${origins.site}/pt/peptides?categoria=${category}&frente=${product.slug}`, { waitUntil: 'domcontentloaded' });
    const human = page.locator('[data-character]:visible');
    await expect(human).toHaveAttribute('data-ready', 'true', { timeout: 60_000 });
    const controls = page.locator('[data-human-controls]:visible');
    const canvas = human.frameLocator('iframe').locator('canvas');
    const poses = [
      ['Repouso', '1.000'], ['Duplo bíceps', '6.000'], ['Peito lateral', '13.000'],
      ['Costas', '22.000'], ['Clássica', '30.000'],
    ] as const;
    await poses.reduce(async (previous, [pose, time]) => {
      await previous;
      await controls.getByRole('button', { name: pose, exact: true }).click();
      await expect(canvas).toHaveAttribute('data-rendered-state', new RegExp(`"poseTime":"${time}"`, 'u'));
      await ['esquerda', 'direita'].reduce(async (priorSide, side) => {
        await priorSide;
        await controls.getByRole('button', { name: `Mão ${side}`, exact: true }).click();
        const view = `hands-${side === 'esquerda' ? 'left' : 'right'}`;
        await expect(canvas).toHaveAttribute('data-rendered-state', new RegExp(`"view":"${view}"`, 'u'));
        await expect(canvas, `${side} hand must be drawn in ${pose}`)
          .toHaveAttribute('data-hand-drawn', 'true');
        await expect.poll(async () => {
          const frame: unknown = JSON.parse(await canvas.getAttribute('data-rendered-hand') ?? 'null');
          return typeof frame === 'object' && frame !== null && 'side' in frame
            && frame.side === (side === 'esquerda' ? 'Left' : 'Right')
            && 'fits' in frame && frame.fits === true;
        }, { message: `${side} hand must fit in ${pose}` }).toBe(true);
      }, Promise.resolve());
    }, Promise.resolve());
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await ['esquerda', 'direita'].reduce(async (previous, side) => {
      await previous;
      await controls.getByRole('button', { name: 'Duplo bíceps', exact: true }).click();
      await controls.getByRole('button', { name: `Mão ${side}`, exact: true }).click();
      await controls.getByRole('button', { name: 'Movimentar humano', exact: true }).click();
      await expect.poll(async () => {
        const state: unknown = JSON.parse(await canvas.getAttribute('data-rendered-state') ?? 'null');
        return typeof state === 'object' && state !== null && 'poseTime' in state
          && typeof state.poseTime === 'string' && Number(state.poseTime) > 7;
      }).toBe(true);
      await expect(canvas).toHaveAttribute('data-hand-drawn', 'true');
      await expect(canvas).toHaveAttribute('data-rendered-hand', /"fits":true/u);
      await controls.getByRole('button', { name: 'Pausar humano', exact: true }).click();
    }, Promise.resolve());
    await expect(page.locator('[data-front]:visible')).toContainText(product.name);
  } finally {
    await client.end();
    await product.archive();
  }
});
const sourceTimeline = (slug: string, hair = false): BodyTimelineDocument => ({
  version: 1,
  compoundSlug: slug,
  review: { status: 'published', checkedAt: '2026-12-31', note: 'Private e2e review.' },
  sources: [{
    id: 'study',
    title: 'Acceptance fixture study',
    url: 'https://example.org/study',
    basis: 'clinical',
    route: 'Study formulation',
    population: 'Study adults',
    context: words('Contexto específico do estudo.'),
  }],
  channels: [{
    id: hair ? 'coverage' : 'fat',
    feature: hair ? 'hair' : 'adiposity',
    region: hair ? 'scalp' : 'body',
    mode: 'appearance',
    label: words(hair ? 'Cobertura capilar' : 'Composição corporal'),
    context: words('Evolução ilustrativa.'),
    sourceIds: ['study'],
    frames: [
      {
        label: words('Início'), text: words('Referência.'), span: null, value: 0,
      },
      {
        label: words('68 semanas'),
        text: words('Observação publicada.'),
        span: { from: 68, to: 68, unit: 'semana' },
        value: 1,
      },
    ],
  }, ...(!hair ? [{
    id: 'appetite',
    feature: 'appetite' as const,
    region: 'abdomen' as const,
    mode: 'mechanism' as const,
    label: words('Apetite'),
    context: words('Via ilustrada.'),
    sourceIds: ['study'],
    frames: [
      {
        label: words('Referência'), text: words('Referência.'), span: null, value: 0,
      },
      {
        label: words('Resposta aguda'),
        text: words('Via observada.'),
        span: { from: 2, to: 2, unit: 'hora' as const },
        value: 1,
      },
    ],
  }] : [])],
});

test('005/FR-040–049, T-077/093: sourced stages reverse, preserve poses and reset between real compounds', async ({ page, request }) => {
  test.setTimeout(240_000);
  const fat = await publishProduct(request, { sealedShelfDays: null, reconstitutedShelfDays: 28 });
  const hair = await publishProduct(request, { sealedShelfDays: null, reconstitutedShelfDays: 28 });
  const neutral = await publishProduct(request, {
    sealedShelfDays: null, reconstitutedShelfDays: 28,
  });
  const client = await db();
  try {
    await ([
      [fat, sourceTimeline(fat.slug)], [hair, sourceTimeline(hair.slug, true)],
    ] as const).reduce(async (previous, [product, document]) => {
      await previous;
      await client.query('UPDATE products SET guide = $1::jsonb WHERE slug = $2', [JSON.stringify({
        scalars: {},
        texts: {
          expectationTimeline: { pt: '4 semanas: Texto publicado original.', en: '4 weeks: Original published text.' },
        },
        reconstitution: null,
        syringe: null,
        protocolTiers: null,
        blendComponents: null,
        gaps: [],
        insights: { bodyTimeline: document },
      }), product.slug]);
    }, Promise.resolve());
    await client.query(`UPDATE products SET category_id = (
      SELECT category_id FROM products WHERE slug = $1
    ) WHERE slug IN ($2, $3)`, [fat.slug, hair.slug, neutral.slug]);
    const category = `cat-${fat.slug.replace(/^e2e-/u, '')}`;
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(
      `${origins.site}/pt/peptides?categoria=${category}&frente=${fat.slug}`,
      { waitUntil: 'domcontentloaded' },
    );
    const human = page.locator('[data-character]:visible');
    await expect(human).toHaveAttribute('data-ready', 'true', { timeout: 60_000 });
    const canvas = human.frameLocator('iframe').locator('canvas');
    const state = async () => JSON.parse(await canvas.getAttribute('data-rendered-effect') ?? '{}') as {
      compound: string; focus: string; composition: [number, number]; hair: number;
      channels: { id: string; amount: number }[];
    };
    const stages = page.locator('[data-evolution]:visible');
    const range = stages.getByRole('slider');
    const controls = page.locator('[data-human-controls]:visible');
    await expect.poll(async () => (await state()).compound).toBe(fat.slug);
    const sources = stages.locator('[data-evolution-sources]');
    await expect(sources).toBeVisible();
    await sources.locator('summary').click();
    await expect(sources.getByRole('link', { name: 'Acceptance fixture study', exact: true }))
      .toHaveAttribute('href', 'https://example.org/study');
    await expect(sources).toContainText('Study formulation');
    await expect(sources).toContainText('Study adults');
    await expect(sources).toContainText('Contexto específico do estudo.');
    await expect(sources).not.toContainText('Private e2e review');
    await human.locator('iframe').evaluate((node) => { node.setAttribute('data-acceptance-node', 'retained'); });
    await expect(range).toHaveAttribute('aria-valuetext', 'Início');
    await range.press('End');
    await expect.poll(async () => (await state()).composition[1]).toBeCloseTo(23, 2);
    await range.press('Home');
    await expect.poll(async () => (await state()).composition[1]).toBeCloseTo(35, 2);
    await stages.getByRole('button', { name: 'Apetite', exact: true }).click();
    await expect.poll(async () => (await state()).focus).toBe('appetite');
    const mechanismBefore = await canvas.screenshot();
    await range.press('End');
    await expect(range).toHaveAttribute('aria-valuetext', 'Resposta aguda');
    await expect.poll(async () => (await state()).channels.find((channel) => channel.id === 'appetite')?.amount).toBe(1);
    const mechanismAfter = await canvas.screenshot();
    expect(mechanismAfter.equals(mechanismBefore)).toBe(false);
    await stages.getByRole('button', { name: 'Composição corporal', exact: true }).click();
    await expect(range).toHaveValue('0');
    await expect.poll(async () => (await state()).channels.find((channel) => channel.id === 'appetite')?.amount).toBe(1);
    await controls.getByRole('button', { name: 'Clássica', exact: true }).click();
    await controls.getByRole('button', { name: 'Mão esquerda', exact: true }).click();
    await expect(canvas).toHaveAttribute('data-rendered-state', /"view":"hands-left"/u);
    await controls.getByRole('button', { name: 'Mão direita', exact: true }).click();
    await expect(canvas).toHaveAttribute('data-rendered-state', /"view":"hands-right"/u);
    await range.press('End');
    await expect(canvas).toHaveAttribute('data-rendered-state', /"poseTime":"30.000"/u);
    await expect(controls.getByRole('button', { name: 'Movimentar humano', exact: true })).toBeDisabled();
    await page.locator('[data-published-timeline]:visible > summary').click();
    await expect(page.locator('[data-published-timeline]:visible')).toContainText('Texto publicado original.');
    const published = await request.get(`${origins.site}/pt/peptides/texto/${fat.slug}.json`);
    expect(published.status()).toBe(200);
    const publicText = await published.text();
    expect(publicText).toContain('bodyTimeline');
    expect(publicText).not.toContain('Private e2e review');
    expect(publicText).not.toContain('checkedAt');
    const choose = async (name: string) => {
      await page.locator('[data-board="desktop"] ol[aria-label="Peptídeos"]')
        .getByRole('button').filter({ hasText: name }).click();
    };
    await choose(hair.name);
    await expect.poll(async () => (await state()).compound).toBe(hair.slug);
    await expect.poll(async () => (await state()).hair).toBeCloseTo(0.08, 2);
    await expect.poll(async () => (await state()).composition[1]).toBeCloseTo(15, 2);
    await expect(canvas).toHaveAttribute('data-rendered-state', /"poseTime":"30.000"/u);
    await range.press('End');
    await expect.poll(async () => (await state()).hair).toBeCloseTo(1, 2);
    await choose(neutral.name);
    await expect.poll(async () => (await state()).compound).toBe(neutral.slug);
    await expect(stages).toHaveCount(0);
    await expect.poll(async () => (await state()).channels).toHaveLength(0);
    await expect.poll(async () => (await state()).hair).toBeCloseTo(1, 2);
    await expect(human.locator('iframe')).toHaveAttribute('data-acceptance-node', 'retained');
  } finally {
    await client.end();
    await neutral.archive();
    await hair.archive();
    await fat.archive();
  }
});

test('005/AC-057.3, T-074: published internal effects keep the anatomical view and return to the retained human', async ({ page, request }) => {
  test.setTimeout(180_000);
  const product = await publishProduct(request, {
    sealedShelfDays: null, reconstitutedShelfDays: 28,
  });
  const client = await db();
  try {
    await client.query(`INSERT INTO body_places (slug, name, system)
      VALUES ('coracao', 'Coração', 'cardiovascular') ON CONFLICT (slug) DO NOTHING`);
    await client.query(`INSERT INTO body_place_points (place_slug, sex, x, y, z, concepts)
      VALUES ('coracao', 'men', 0.052, 0.851, 0.248, '{FMA13884}') ON CONFLICT DO NOTHING`);
    await client.query('UPDATE products SET guide = $1::jsonb WHERE slug = $2', [JSON.stringify({
      scalars: {},
      texts: { benefits: { pt: 'Atua sobre o coração.\nMelhora a aparência da pele.', en: 'Acts on the heart.\nImproves skin appearance.' } },
      insights: { bodyTimeline: sourceTimeline(product.slug) },
      reconstitution: null,
      syringe: null,
      protocolTiers: null,
      blendComponents: null,
      gaps: [],
    }), product.slug]);
    const stored = await client.query("SELECT guide #>> '{texts,benefits,pt}' AS benefits FROM products WHERE slug=$1", [product.slug]);
    expect(stored.rows[0]?.benefits).toContain('coração');
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const category = `cat-${product.slug.replace(/^e2e-/u, '')}`;
    await page.goto(`${origins.site}/pt/peptides?categoria=${category}&frente=${product.slug}`, { waitUntil: 'domcontentloaded' });
    const human = page.locator('[data-character]:visible');
    await expect(human).toHaveAttribute('data-ready', 'true', { timeout: 60_000 });
    const frame = human.locator('iframe');
    await frame.evaluate((node) => { node.setAttribute('data-retained-system-return', 'same-frame'); });
    const canvas = page.frameLocator('iframe[data-retained-system-return="same-frame"]').locator('canvas');
    await page.locator('[data-human-controls]:visible').getByRole('button', { name: 'Clássica', exact: true }).click();
    await expect(canvas).toHaveAttribute('data-rendered-state', /"poseTime":"30.000"/u);
    await page.locator('[data-view="efeitos"]:visible').getByRole('button', { name: 'Efeito 1 de 2', exact: true }).click();
    const internal = page.locator('[data-internal-effect]:visible');
    await expect(internal).toHaveAttribute('data-system', 'cardiovascular');
    await expect(internal.locator('[data-signal="coracao"][data-lit="true"]')).toHaveCount(1);
    await expect(page.locator('[data-character]:visible')).toHaveCount(0);
    await expect(canvas).toHaveAttribute('data-active', 'false');
    const suspendedDraw = await canvas.getAttribute('data-render-sequence');
    await expect(page.locator('[data-view="efeitos"]:visible p[aria-live="polite"]')).toHaveText('Atua sobre o coração.');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await expect(internal.locator('[data-stage="effects"]')).toHaveAttribute('data-live', 'true', { timeout: 60_000 });
    await expect(internal.locator('canvas')).toBeVisible();
    expect(await canvas.getAttribute('data-render-sequence')).toBe(suspendedDraw);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.locator('[data-view="efeitos"]:visible').getByRole('button', { name: 'Efeito 2 de 2', exact: true }).click();
    await expect(internal).toHaveCount(0);
    await expect(human).toHaveAttribute('data-ready', 'true');
    await expect(canvas).toHaveAttribute('data-active', 'true');
    await expect(frame).toHaveAttribute('data-retained-system-return', 'same-frame');
    await expect(canvas).toHaveAttribute('data-rendered-state', /"poseTime":"30.000"/u);
  } finally {
    await client.end();
    await product.archive();
  }
});

test('005/AC-057.1–4: the real published peptide carries the approved human, poses and retry', async ({ page, request }) => {
  // Software WebGL compiles the retained character again when crossing the responsive boundary.
  test.setTimeout(360_000);
  const product = await publishProduct(request, {
    sealedShelfDays: null, reconstitutedShelfDays: 28,
  });
  const client = await db();
  try {
    await client.query('UPDATE products SET guide = $1::jsonb WHERE slug = $2', [JSON.stringify({
      scalars: {},
      texts: {
        benefits: { pt: 'Melhora a aparência da pele.', en: 'Improves skin appearance.' },
        expectationTimeline: { pt: '4 semanas: aparência da pele.', en: '4 weeks: skin appearance.' },
      },
      reconstitution: null,
      syringe: null,
      protocolTiers: null,
      blendComponents: null,
      gaps: [],
    }), product.slug]);
    const stored = await client.query('SELECT guide FROM products WHERE slug = $1', [product.slug]);
    expect(stored.rows[0]?.guide.texts.benefits.pt).toBe('Melhora a aparência da pele.');
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const category = `cat-${product.slug.replace(/^e2e-/u, '')}`;
    await page.goto(`${origins.site}/pt/peptides?categoria=${category}`, { waitUntil: 'domcontentloaded' });
    const human = page.locator('[data-character="v39"]:visible');
    await expect(human).toHaveAttribute('data-ready', 'true', { timeout: 60_000 });
    const checkBounds = async (width: number, height: number) => {
      await page.setViewportSize({ width, height });
      await expect(human).toHaveAttribute('data-ready', 'true', { timeout: 60_000 });
      await expect.poll(async () => page.evaluate(({ w, h }) => {
        const hero = document.querySelector('[data-list-opening="peptide"]')
          ?.getBoundingClientRect();
        const body = [...document.querySelectorAll('[data-character="v39"]')]
          .map((node) => node.getBoundingClientRect()).find((rect) => rect.width > 0);
        if (!hero || !body) return false;
        return hero.height <= h && hero.bottom <= h && hero.top >= 0
            && body.top >= hero.top && body.bottom <= hero.bottom
            && body.right <= w && body.width > 0 && body.height > 0;
      }, { w: width, h: height })).toBe(true);
    };
    await checkBounds(1440, 1000);
    await checkBounds(1280, 800);
    await checkBounds(1440, 1000);
    await expect(page.locator('[data-human-controls]:visible').getByRole('button', { name: 'Movimentar humano', exact: true })).toHaveAttribute('aria-pressed', 'false');
    const canvas = human.frameLocator('iframe').locator('canvas');
    await expect(canvas).toHaveAttribute('data-loaded', 'true');
    const states = [['Repouso', '1.000'], ['Duplo bíceps', '6.000'], ['Peito lateral', '13.000'], ['Costas', '22.000'], ['Clássica', '30.000']] as const;
    await states.reduce(async (previous, [label, time]) => {
      await previous;
      await page.locator('[data-human-controls]:visible').getByRole('button', { name: label, exact: true }).click();
      await expect(canvas).toHaveAttribute('data-rendered-state', new RegExp(`"poseTime":"${time}"`, 'u'));
    }, Promise.resolve());
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.locator('[data-human-controls]:visible').getByRole('button', { name: 'Movimentar humano', exact: true }).click();
    await expect(page.locator('[data-human-controls]:visible').getByRole('button', { name: 'Pausar humano', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await page.locator('[data-human-controls]:visible').getByRole('button', { name: 'Pausar humano', exact: true }).click();
    await expect(page.locator('[data-human-controls]:visible').getByRole('button', { name: 'Movimentar humano', exact: true })).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('[data-board="desktop"]')).toContainText('Melhora a aparência da pele.');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.locator('[data-board="desktop"]').getByRole('tab', { name: 'Linha do tempo', exact: true }).click();
    await expect(page.locator('[data-stage="timeline"]:visible')).toContainText('4 semanas');
    await checkBounds(390, 844);
    await checkBounds(568, 320);
    await checkBounds(390, 844);
    await page.locator('[data-board="phone"]').getByRole('tab', { name: 'Efeitos esperados', exact: true }).click();
    await expect(human).toHaveAttribute('data-ready', 'true', { timeout: 60_000 });
    await expect(page.locator('[data-character="v39"] iframe')).toHaveCount(1);
    const bounds = await human.boundingBox();
    expect(bounds?.width).toBeLessThanOrEqual(390);
    await page.goto(`${origins.site}/en/peptides?categoria=${category}&frente=${product.slug}`, { waitUntil: 'domcontentloaded' });
    const englishHuman = page.locator('[data-character]:visible');
    await expect(englishHuman).toHaveAttribute('data-ready', 'true', { timeout: 60_000 });
    await expect(englishHuman.locator('iframe')).toHaveAttribute('title', 'Interactive human in 3D');
    await expect(englishHuman.frameLocator('iframe').locator('html')).toHaveAttribute('lang', 'en');
    await expect(englishHuman.frameLocator('iframe').locator('canvas')).toHaveAttribute('aria-label', 'Interactive human in 3D. Drag to rotate and use the wheel to zoom.');
  } finally {
    await client.end();
    await product.archive();
  }
});

test('005/AC-057.4: a real published peptide keeps retry after a failed human load', async ({ page, request }) => {
  test.setTimeout(180_000);
  const product = await publishProduct(request, {
    sealedShelfDays: null, reconstitutedShelfDays: 28,
  });
  try {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const category = `cat-${product.slug.replace(/^e2e-/u, '')}`;
    const human = page.locator('[data-character="v39"]:visible');
    await page.route('**/peptide-human/v39/viewer.html*', (route) => route.abort());
    await page.goto(`${origins.site}/pt/peptides?categoria=${category}`, {
      waitUntil: 'domcontentloaded',
    });
    await expect(human.getByRole('button', { name: 'Tentar de novo', exact: true })).toBeVisible({ timeout: 45_000 });
    await expect(page.locator('[data-front]:visible')).toContainText(product.name);
    await page.unroute('**/peptide-human/v39/viewer.html*');
    await human.getByRole('button', { name: 'Tentar de novo', exact: true }).click();
    await expect(human).toHaveAttribute('data-ready', 'true', { timeout: 60_000 });
  } finally {
    await product.archive();
  }
});
