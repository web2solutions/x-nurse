import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import pg from 'pg';
import EngineeringProcess from '../tools/tooling/engineering-process.mjs';
import { origins, ptSite } from './origins';

// 006/AC-024.1 (FR-024): the seed publishes SARMs and supplies, and the public stack read
// keeps a dose range a range, links a member only when its product is published, and a
// second run with the same files changes nothing. Real seed command, real API, real Postgres.

const { site, api } = origins;

const tag = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const sarmSlug = `sarm-${tag}`;
const supplySlug = `insumo-${tag}`;
const stackSlug = `stack-${tag}`;
const sarmName = `SARM ${tag}`;
const supplyName = `Insumo ${tag}`;
const stackName = `Stack ${tag}`;
const absentName = `Composto ausente ${tag}`;
const foodName = `Alimento ${tag}`;
const foodSource = `food-${tag}`;

function extra(slug: string, name: string, type: 'SARM' | 'supply') {
  return {
    externalId: `ext-${slug}`,
    slug,
    name,
    type,
    synonyms: [`sinonimo-${tag}`],
    productClass: 'Classe de teste',
    categorySlug: `cat-${type === 'SARM' ? 'sarm' : 'supply'}-${tag}`,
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

const stack = {
  slug: stackSlug,
  name: stackName,
  categories: ['recovery'],
  risk: 'Moderate',
  summary: `Resumo da stack ${tag}: informativa, não é prescrição.`,
  phases: [
    {
      label: `Semanas 1–4 ${tag}`, weekFrom: 1, weekTo: 4, span: 'week',
    },
  ],
  members: [
    {
      slug: sarmSlug,
      name: sarmName,
      weekFrom: 1,
      weekTo: 4,
      span: 'week',
      doseMin: 250,
      doseMax: 500,
      unit: 'mg',
      frequency: 'Em dia sim, dia não',
      note: `Nota ${tag} do membro publicado`,
    },
    {
      slug: `ausente-${tag}`,
      name: absentName,
      weekFrom: 1,
      weekTo: 4,
      span: 'week',
      doseMin: 10,
      doseMax: 10,
      unit: 'mg',
      frequency: null,
      note: null,
    },
  ],
};

type SeedSummary = {
  sarms: { created: number; updated: number; unchanged: number };
  stacks: { created: number; updated: number; unchanged: number };
};

function runSeed(root: string, files: string[]): { status: number | null; out: string } {
  const seeded = spawnSync(
    process.execPath,
    new EngineeringProcess().cliArguments('tools/seed/src/seed-cli.ts', files),
    { cwd: root, env: process.env, encoding: 'utf8' },
  );
  return { status: seeded.status, out: `${seeded.stdout}\n${seeded.stderr}` };
}

function summaryOf(out: string): SeedSummary {
  const line = out.trim().split('\n').filter((text) => text.trimStart().startsWith('{')).pop();
  expect(line, `seed report not found in: ${out}`).toBeTruthy();
  return JSON.parse(line as string) as SeedSummary;
}

test('AC-024.1 the seed publishes SARMs and supplies, and the public stack keeps dose ranges and published-only links', async ({ page, request }) => {
  test.setTimeout(180_000);
  const dir = mkdtempSync(path.join(tmpdir(), 'xn-stacks-e2e-'));
  const compounds = path.join(dir, 'compounds.json');
  const foods = path.join(dir, 'foods.json');
  const extras = path.join(dir, 'extras.json');
  const stacks = path.join(dir, 'stacks.json');
  writeFileSync(compounds, JSON.stringify([]));
  writeFileSync(foods, JSON.stringify([{
    sourceId: foodSource,
    namePt: foodName,
    nameEn: null,
    category: 'Grãos',
    servingUnit: 'g',
    servingSizeGrams: 100,
    nutrients: { calories: 100, protein: 3 },
  }]));
  writeFileSync(extras, JSON.stringify([
    extra(sarmSlug, sarmName, 'SARM'),
    extra(supplySlug, supplyName, 'supply'),
  ]));
  writeFileSync(stacks, JSON.stringify([stack]));
  const root = fileURLToPath(new URL('..', import.meta.url));

  const first = runSeed(root, [compounds, foods, extras, stacks]);
  expect(first.status, first.out).toBe(0);
  const firstReport = summaryOf(first.out);
  expect(firstReport.sarms.created).toBe(2);
  expect(firstReport.stacks.created).toBe(1);

  try {
    // A SARM is a published product of type SARM and a supply of type supply.
    await page.goto(`${ptSite(site, '/sarms')}?q=${encodeURIComponent(sarmName)}`);
    await expect(page.getByRole('link', { name: new RegExp(sarmName, 'u') }).first()).toBeVisible();
    await page.goto(`${ptSite(site, '/controle-de-danos')}/${supplySlug}`);
    await expect(page.getByRole('heading', { name: supplyName })).toBeVisible();

    // The public stack index lists the seeded stack.
    await page.goto(`${ptSite(site, '/stacks')}?q=${encodeURIComponent(stackName)}`);
    await page.getByRole('link', { name: new RegExp(stackName, 'u') }).click();

    // A stated dose range stays a minimum and a maximum; a single dose stays single.
    await expect(page.getByRole('heading', { name: stackName })).toBeVisible();
    await expect(page.getByText('250–500 mg')).toBeVisible();
    await expect(page.getByText('10 mg')).toBeVisible();
    await expect(page.getByText('10–10 mg')).toHaveCount(0);

    // The member with a published product links to it; the absent one stays plain text.
    const linked = page.getByRole('link', { name: sarmName });
    await expect(linked).toBeVisible();
    expect(await linked.getAttribute('href')).toContain(ptSite('', `/sarms/${sarmSlug}`));
    // The wave-3 tower stage also names the member; the body text is the exact match.
    await expect(page.getByText(absentName, { exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: absentName })).toHaveCount(0);

    // The public API read agrees: the linked member carries the product type.
    const read = await request.get(`${api}/v1/public/stacks/${stackSlug}`);
    expect(read.status()).toBe(200);
    const body = await read.json() as {
      members: { slug: string; doseMin: number; doseMax: number; productType: string | null }[];
    };
    const linkedMember = body.members.find((member) => member.slug === sarmSlug);
    expect(linkedMember).toMatchObject({ doseMin: 250, doseMax: 500, productType: 'SARM' });
    expect(body.members.find((member) => member.slug === `ausente-${tag}`)?.productType).toBeNull();

    // The same files a second time change nothing.
    const second = runSeed(root, [compounds, foods, extras, stacks]);
    expect(second.status, second.out).toBe(0);
    const secondReport = summaryOf(second.out);
    expect(secondReport.sarms.created).toBe(0);
    expect(secondReport.sarms.updated).toBe(0);
    expect(secondReport.sarms.unchanged).toBe(2);
    expect(secondReport.stacks.created).toBe(0);
    expect(secondReport.stacks.updated).toBe(0);
    expect(secondReport.stacks.unchanged).toBe(1);

    // The page still renders after the re-run.
    await page.reload();
    await expect(page.getByText('250–500 mg')).toBeVisible();
  } finally {
    rmSync(dir, { recursive: true, force: true });
    const client = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
    await client.connect();
    try {
      // stack_phases and stack_members reference the stack row: children first.
      const stackRow = await client.query('SELECT id FROM stacks WHERE slug = $1', [stackSlug]);
      if (stackRow.rows.length > 0) {
        await client.query('DELETE FROM stack_phases WHERE stack_id = $1', [stackRow.rows[0].id]);
        await client.query('DELETE FROM stack_members WHERE stack_id = $1', [stackRow.rows[0].id]);
        await client.query('DELETE FROM stacks WHERE id = $1', [stackRow.rows[0].id]);
      }
      await client.query('DELETE FROM products WHERE slug = ANY($1::text[])', [[sarmSlug, supplySlug]]);
      await client.query(
        'DELETE FROM foods WHERE id IN (SELECT food_id FROM food_source_ids WHERE source_id = $1)',
        [foodSource],
      );
    } finally {
      await client.end();
    }
  }
});
