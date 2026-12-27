import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import pg from 'pg';
import EngineeringProcess from '../tools/tooling/engineering-process.mjs';
import { origins, ptSite } from './origins';

// A published steroid, SARM, and supply open the compound dossier under the hero, carrying
// the class, route, frequency, half-life, and cycle the seed already stored. A supplement
// keeps the peptide guide sections, and so does a supply that carries a peptide guide (the
// hCG pattern). An oral does not get the subcutaneous planner.

const { site } = origins;
const tag = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const pages = [
  { type: 'steroid' as const, section: 'esteroides', kicker: 'Guia de esteroides' },
  { type: 'supplement' as const, section: 'suplementos', kicker: 'Guia de suplementos' },
  { type: 'SARM' as const, section: 'sarms', kicker: 'Guia de SARMs' },
  { type: 'supply' as const, section: 'controle-de-danos', kicker: 'Guia de controle de danos' },
];

function compound(type: 'steroid' | 'supplement' | 'SARM' | 'supply') {
  const slug = `${type.toLowerCase()}-${tag}`;
  return {
    externalId: `ext-${slug}`,
    slug,
    name: `${type} ${tag}`,
    type,
    synonyms: [],
    productClass: 'Classe de teste',
    categorySlug: `cat-${type.toLowerCase()}-${tag}`,
    categoryNameEn: `Class ${tag}`,
    categoryNamePt: `Classe ${tag}`,
    halfLife: '1D',
    primaryRoute: 'Oral',
    doseFrequency: 'once-daily',
    cycleMinWeeks: 4,
    cycleMaxWeeks: 8,
    pctRequired: false,
    ancillaryRequired: false,
    weeklyDecayFactor: null,
    maxEfficacyWeeks: null,
    muscleGrowthScore: 3,
    fatLossScore: null,
    strengthScore: null,
    enduranceScore: null,
    recoveryScore: null,
    cognitionScore: null,
    leanMassGainPerWeekMaleLb: null,
    leanMassGainPerWeekFemaleLb: null,
    fatLossPerWeekMaleLb: null,
    fatLossPerWeekFemaleLb: null,
    sourceNotes: `PROSE-${tag} do not show`,
  };
}

test('a published page of each catalog opens the stored guide', async ({ page }) => {
  test.setTimeout(240_000);
  const dir = mkdtempSync(path.join(tmpdir(), 'xn-guide-e2e-'));
  const compounds = path.join(dir, 'compounds.json');
  const foods = path.join(dir, 'foods.json');
  const extras = path.join(dir, 'extras.json');
  const rows = pages.map((item) => compound(item.type));
  // A supply that carries a peptide guide (hCG pattern) keeps the peptide reading.
  const hcg = {
    ...compound('supply'),
    externalId: `ext-supply-hcg-${tag}`,
    slug: `supply-hcg-${tag}`,
    name: `hCG ${tag}`,
    categorySlug: `cat-supply-hcg-${tag}`,
  };
  writeFileSync(compounds, JSON.stringify(rows.filter((row) => row.type === 'steroid' || row.type === 'supplement')));
  writeFileSync(extras, JSON.stringify([...rows.filter((row) => row.type === 'SARM' || row.type === 'supply'), hcg]));
  writeFileSync(foods, '[]');
  const root = fileURLToPath(new URL('..', import.meta.url));
  const seeded = spawnSync(
    process.execPath,
    new EngineeringProcess().cliArguments('tools/seed/src/seed-cli.ts', [compounds, foods, extras]),
    { cwd: root, env: process.env, encoding: 'utf8' },
  );
  expect(seeded.status, `${seeded.stdout}\n${seeded.stderr}`).toBe(0);

  const overlay = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await overlay.connect();
  try {
    await overlay.query('ALTER TABLE products ADD COLUMN IF NOT EXISTS guide jsonb');
    await overlay.query('UPDATE products SET guide = $1::jsonb WHERE slug = $2', [
      JSON.stringify({
        scalars: { aminoAcidSequence: 'ACDCACDCACDC' },
        texts: {},
        reconstitution: null,
        syringe: null,
        protocolTiers: null,
        blendComponents: null,
        gaps: [],
      }),
      hcg.slug,
    ]);
  } finally {
    await overlay.end();
  }

  try {
    // Steroid, SARM, and plain supply read as compounds: the dossier under the hero carries
    // the stored records; the peptide guide sections stay out.
    await pages.filter((item) => item.type !== 'supplement').reduce(async (previous, item) => {
      await previous;
      const row = rows.find((candidate) => candidate.type === item.type);
      if (!row) throw new Error(item.type);
      await page.goto(`${ptSite(site, `/${item.section}/${row.slug}`)}`, { waitUntil: 'domcontentloaded' });
      await expect(page.getByTestId('guide-kicker')).toContainText(item.kicker);
      const dossier = page.getByTestId('compound-dossier');
      await expect(dossier).toBeVisible();
      await expect(dossier.getByTestId('compound-class')).toContainText('Classe de teste');
      await expect(dossier.getByTestId('compound-route')).toContainText('Oral');
      await expect(dossier).toContainText('Uma vez ao dia');
      await expect(dossier.getByTestId('compound-cycle')).toContainText('4–8');
      await expect(dossier.getByTestId('compound-half-life')).toContainText('1D');
      await expect(page.getByTestId('guide-range-record')).toHaveCount(0);
      await expect(page.getByTestId('cycle-planner')).toHaveCount(0);
      await expect(page.getByText(`PROSE-${tag}`)).toHaveCount(0);
      await expect(page.getByText('Ficha em preparação')).toHaveCount(0);
    }, Promise.resolve());

    // A supplement keeps the peptide guide sections from the stored fields.
    const supplement = rows.find((candidate) => candidate.type === 'supplement');
    if (!supplement) throw new Error('supplement');
    await page.goto(`${ptSite(site, '/suplementos')}/${supplement.slug}`, { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('guide-kicker')).toContainText('Guia de suplementos');
    await expect(page.getByTestId('guide-range-record')).toContainText('Uma vez ao dia');
    await expect(page.getByTestId('guide-cycle-record')).toContainText('4–8 semanas');
    await expect(page.getByTestId('compound-dossier')).toHaveCount(0);
    await expect(page.getByTestId('cycle-planner')).toHaveCount(0);
    await expect(page.getByText(`PROSE-${tag}`)).toHaveCount(0);
    await expect(page.getByText('Ficha em preparação')).toHaveCount(0);

    // A supply with a peptide guide keeps the peptide reading (hCG pattern).
    await page.goto(`${ptSite(site, '/controle-de-danos')}/${hcg.slug}`, { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('guide-kicker')).toContainText('Guia de controle de danos');
    await expect(page.getByTestId('guide-range-record')).toContainText('Uma vez ao dia');
    await expect(page.getByTestId('guide-cycle-record')).toContainText('4–8 semanas');
    await expect(page.getByTestId('compound-dossier')).toHaveCount(0);
    await expect(page.getByTestId('cycle-planner')).toHaveCount(0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
    const client = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
    await client.connect();
    try {
      await client.query('DELETE FROM products WHERE slug = ANY($1::text[])', [[...rows.map((row) => row.slug), hcg.slug]]);
    } finally {
      await client.end();
    }
  }
});
