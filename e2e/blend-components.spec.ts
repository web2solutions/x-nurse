import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import pg from 'pg';
import EngineeringProcess from '../tools/tooling/engineering-process.mjs';
import { createOperator, operatorPassword } from './support';
import { origins } from './origins';

// 006/FR-003 §8, decision 0019 item 12: a blend that names a component the snapshot does not
// hold stays a draft and the admin publish refuses it naming the component; a later import
// completes the link and the publish goes through. Real seed command, real API, real Postgres.

const { api } = origins;

const tag = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const blendSlug = `blend-${tag}`;
const componentSlug = `componente-${tag}`;
const componentSource = `ext-${componentSlug}`;

function compound(slug: string, name: string, type: string, extra: Record<string, unknown> = {}) {
  return {
    externalId: `ext-${slug}`,
    slug,
    name,
    type,
    synonyms: [],
    productClass: 'Classe de teste',
    categorySlug: `cat-${tag}`,
    categoryNameEn: `Class ${tag}`,
    categoryNamePt: `Classe ${tag}`,
    halfLife: null,
    primaryRoute: 'Oral',
    doseFrequency: 'once-daily',
    cycleMinWeeks: null,
    cycleMaxWeeks: null,
    pctRequired: false,
    ancillaryRequired: false,
    weeklyDecayFactor: null,
    maxEfficacyWeeks: null,
    muscleGrowthScore: null,
    fatLossScore: null,
    strengthScore: null,
    enduranceScore: null,
    recoveryScore: null,
    cognitionScore: null,
    leanMassGainPerWeekMaleLb: null,
    leanMassGainPerWeekFemaleLb: null,
    fatLossPerWeekMaleLb: null,
    fatLossPerWeekFemaleLb: null,
    sourceNotes: null,
    ...extra,
  };
}

test('a blend with an open component link stays a draft until a later import completes it', async ({ request }) => {
  test.setTimeout(120_000);
  const dir = mkdtempSync(path.join(tmpdir(), 'xn-blend-e2e-'));
  const compounds = path.join(dir, 'compounds.json');
  const foods = path.join(dir, 'foods.json');
  const root = fileURLToPath(new URL('..', import.meta.url));
  const seed = () => {
    const run = spawnSync(
      process.execPath,
      new EngineeringProcess().cliArguments('tools/seed/src/seed-cli.ts', [compounds, foods]),
      { cwd: root, env: process.env, encoding: 'utf8' },
    );
    expect(run.status, `${run.stdout}\n${run.stderr}`).toBe(0);
    // runSeedCommand writes the summary through `write`, which defaults to stderr.
    return JSON.parse(run.stderr) as { compounds: { missingComponents: number } };
  };
  writeFileSync(foods, JSON.stringify([]));
  writeFileSync(compounds, JSON.stringify([
    compound(blendSlug, `Blend ${tag}`, 'blend', {
      components: [{ sourceId: componentSource, amount: '10 mg' }],
    }),
  ]));
  const client = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  // Connect before the try: the cleanup in finally must never queue a query on an unconnected
  // client, which would hang and mask the real failure behind the test timeout.
  await client.connect();

  try {
    const first = seed();
    expect(first.compounds.missingComponents).toBe(1);
    const draft = await client.query(
      'SELECT lifecycle FROM products WHERE slug = $1',
      [blendSlug],
    );
    expect(draft.rows).toEqual([{ lifecycle: 'draft' }]);

    const json = { 'content-type': 'application/json' };
    const signIn = await request.post(`${api}/v1/admin/auth/sign-in`, {
      headers: json,
      data: { email: createOperator('catalog editor'), password: operatorPassword },
    });
    const { token } = await signIn.json() as { token: string };
    const headers = { ...json, authorization: `Bearer ${token}` };
    const found = await request.get(
      `${api}/v1/admin/catalog/products?type=blend&lifecycle=draft`,
      { headers },
    );
    expect(found.status()).toBe(200);
    const { products } = await found.json() as { products: { id: string; slug: string }[] };
    const blend = products.find((product) => product.slug === blendSlug);
    expect(blend, 'the seeded blend shows on the operator list').toBeTruthy();
    const refused = await request.post(
      `${api}/v1/admin/catalog/products/${blend!.id}/publish`,
      { headers, data: {} },
    );
    expect(refused.status(), await refused.text()).toBe(422);
    const denial = await refused.json() as { fields: string[] };
    expect(denial.fields).toEqual([`component:${componentSource}`]);

    // The later import is the same export updated with the missing component: the blend is
    // applied again, the reconciliation pass links it and flips it to published.
    writeFileSync(compounds, JSON.stringify([
      compound(blendSlug, `Blend ${tag}`, 'blend', {
        components: [{ sourceId: componentSource, amount: '10 mg' }],
      }),
      compound(componentSlug, `Componente ${tag}`, 'supplement'),
    ]));
    const second = seed();
    expect(second.compounds.missingComponents).toBe(0);
    const published = await client.query(
      'SELECT lifecycle FROM products WHERE slug = $1',
      [blendSlug],
    );
    expect(published.rows).toEqual([{ lifecycle: 'published' }]);
    const accepted = await request.post(
      `${api}/v1/admin/catalog/products/${blend!.id}/publish`,
      { headers, data: {} },
    );
    expect(accepted.status(), await accepted.text()).toBe(200);
  } finally {
    rmSync(dir, { recursive: true, force: true });
    await client.query('DELETE FROM products WHERE slug = ANY($1::text[])', [[blendSlug, componentSlug]])
      .catch(() => {});
    await client.end().catch(() => {});
  }
});
