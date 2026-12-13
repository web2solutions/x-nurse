import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import pg from 'pg';
import EngineeringProcess from '../tools/tooling/engineering-process.mjs';
import { origins } from './origins';

// A published steroid, SARM, supplement, and supply open the same guide sections from the
// fields the seed already stored. An oral does not get the subcutaneous planner.

const { site } = origins;
const tag = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const pages = [
  { type: 'steroid' as const, section: 'esteroides', kicker: 'Guia de esteroides' },
  { type: 'supplement' as const, section: 'suplementos', kicker: 'Guia de suplementos' },
  { type: 'SARM' as const, section: 'sarms', kicker: 'Guia de SARMs' },
  { type: 'supply' as const, section: 'insumos', kicker: 'Guia de insumos' },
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
  writeFileSync(compounds, JSON.stringify(rows.filter((row) => row.type === 'steroid' || row.type === 'supplement')));
  writeFileSync(extras, JSON.stringify(rows.filter((row) => row.type === 'SARM' || row.type === 'supply')));
  writeFileSync(foods, '[]');
  const root = fileURLToPath(new URL('..', import.meta.url));
  const seeded = spawnSync(
    process.execPath,
    new EngineeringProcess().cliArguments('tools/seed/src/seed-cli.ts', [compounds, foods, extras]),
    { cwd: root, env: process.env, encoding: 'utf8' },
  );
  expect(seeded.status, `${seeded.stdout}\n${seeded.stderr}`).toBe(0);

  try {
    await pages.reduce(async (previous, item) => {
      await previous;
      const row = rows.find((candidate) => candidate.type === item.type);
      if (!row) throw new Error(item.type);
      await page.goto(`${site}/${item.section}/${row.slug}`, { waitUntil: 'domcontentloaded' });
      await expect(page.getByTestId('guide-kicker')).toContainText(item.kicker);
      await expect(page.getByTestId('guide-range-record')).toContainText('Uma vez ao dia');
      await expect(page.getByTestId('guide-cycle-record')).toContainText('4–8 semanas');
      await expect(page.getByTestId('cycle-planner')).toHaveCount(0);
      await expect(page.getByText(`PROSE-${tag}`)).toHaveCount(0);
      await expect(page.getByText('Ficha em preparação')).toHaveCount(0);
    }, Promise.resolve());
  } finally {
    rmSync(dir, { recursive: true, force: true });
    const client = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
    await client.connect();
    try {
      await client.query('DELETE FROM products WHERE slug = ANY($1::text[])', [rows.map((row) => row.slug)]);
    } finally {
      await client.end();
    }
  }
});
