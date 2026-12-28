import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import {
  mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync, appendFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

// 039/AC-005.1–3, AC-008.1, AC-012.1, AC-016.1–3, AC-017.1, AC-020.1–3,
// AC-021.1–4, AC-021.6–7, AC-022.1, AC-022.4–5, AC-023.1–6, AC-024.1–2,
// AC-024.4–6, AC-025.1–3, AC-026.1–4, AC-027.1–10, AC-028.1, AC-028.5, AC-029.1–4,
// AC-030.1–3, AC-031.1–3, AC-032.1–4, AC-033.1–2, AC-034.1–4, AC-035.1, AC-036.1, AC-037.1.
// 041/AC-008.1, AC-013.4, AC-013.6–7. Real console, real files, local loopback.
// 042/AC-002.1–2, AC-009.1–2, AC-012.1, AC-015.1–2, AC-016.1, AC-017.1, AC-018.2, AC-019.1.
// 045/AC-001.1–2, AC-005.1, AC-007.1.
// 046/AC-001.1, AC-002.1–3, AC-004.1, AC-005.2, AC-006.1–2, AC-007.1,
// AC-008.1, AC-009.1–2, AC-011.1, AC-012.1, AC-013.1.

const extractRoot = fileURLToPath(new URL('../../x-extract-cursor-443', import.meta.url));
const nurseRoot = fileURLToPath(new URL('..', import.meta.url));
const uiRoot = join(nurseRoot, 'apps/lake-console/dist');
const secret = 'lake-console-e2e-secret';
const port = '18741';

type LakeFixture = {
  root: string;
  exportDir: string;
  guard: string;
  bin: string;
  findingId: string;
  rejectId: string;
  buildRun: string;
  releaseId: string;
  seeds: string;
  sourceUrl: string;
  carrotUrl: string;
  laterUrl: string;
  peruUrl: string;
  outOfRangeId: string;
  repeatId: string;
  encyclopediaId: string;
  classFile: string;
  pages: Server;
};

const catalogTables = [
  'catalog_import_runs', 'catalog_recipe_diets', 'catalog_recipe_items', 'catalog_recipes',
  'diet_menus', 'diet_pages', 'food_aliases', 'food_confirmations',
  'food_ingredient_scientific_names', 'food_nutrients', 'food_source_ids', 'foods',
  'glossary_terms', 'guide_articles', 'guide_categories', 'guide_recommendations',
  'guide_recommendation_publications', 'guide_recommendation_sets', 'library_exercises',
  'product_categories', 'product_citations', 'product_field_values', 'product_formula_components',
  'product_import_profiles', 'product_launch', 'product_texts', 'products', 'program_days',
  'program_exercises', 'programs', 'published_measures', 'published_nutrients', 'stack_members',
  'stack_phases', 'stacks', 'nutrient_estimates', 'food_index_sources', 'body_places',
  'body_place_points', 'product_classes', 'collaterals', 'collateral_evidence', 'collateral_paths',
  'collateral_effects', 'product_facts', 'harm_control_contexts',
];

const requiredSeeds = [
  'packages/adapters/data/exercises.json',
  'packages/adapters/data/food-corrections.json',
  'packages/adapters/data/keto-food-sources.json',
  'packages/adapters/data/sourced-nutrient-fills-2.json',
  'packages/adapters/data/sourced-nutrient-fills-3.json',
  'packages/adapters/data/sourced-nutrient-fills.json',
  'packages/adapters/data/sr-legacy-empty-fills.json',
  'seed/body-places.json',
  'seed/collaterals.json',
  'seed/harm-control.json',
  'seed/product-classes.json',
  'seed/product-facts.json',
  'seed/glossary-import.json',
  'seed/lake-derivations.json',
  'seed/offered-vial-mg.json',
  'seed/peptide-guide-insights.json',
  'seed/peptide-guide.json',
  'seed/sarms-supplies.json',
  'seed/stacks.json',
  'tools/seed/data/change-set.json',
  'tools/seed/data/compounds.json',
  'tools/seed/data/demo-programs.json',
  'tools/seed/data/diet-menus.json',
  'tools/seed/data/diet-recipes.json',
  'tools/seed/data/diets.json',
  'tools/seed/data/foods.json',
  'tools/seed/data/glycemic-indices.json',
  'tools/seed/data/ingredient-names.json',
  'tools/seed/data/keto-foods.json',
  'tools/seed/data/pharmacopoeia-items.json',
  'tools/seed/data/scientific-names.json',
  'tools/seed/data/supplement-names.json',
];

function digest(body: Buffer | string): string {
  return createHash('sha256').update(body).digest('hex');
}

function writeCompleteExport(exportDir: string): void {
  const counts: Record<string, number> = {};
  catalogTables.forEach((name) => {
    counts[name] = 0;
    writeFileSync(join(exportDir, `${name}.jsonl`), '');
  });
  const extraFoods = Array.from({ length: 51 }, (_, index) => JSON.stringify({
    id: `food-extra-${index + 1}`,
    name_pt: `Alimento ${index + 1}`,
    name_en: `Food ${index + 1}`,
    category: 'Frutas',
    glycemic_index: null,
  }));
  const foods = [
    JSON.stringify({
      id: 'food-banana', name_pt: 'Banana', name_en: 'Banana', category: 'Frutas', glycemic_index: null,
    }),
    JSON.stringify({
      id: 'food-carrot', name_pt: 'Cenoura', name_en: 'Carrot', category: 'Hortalicas', glycemic_index: null,
    }),
    ...extraFoods,
  ].join('\n');
  const exercises = JSON.stringify({
    id: 'ex-squat', name: 'Agachamento', name_en: 'Squat', steps: ['Fique em pe'], tips: [], mistakes: [],
  });
  const categories = JSON.stringify({
    id: 'cat-peptides', name_en: 'Peptides', name_pt: 'Peptides',
  });
  const nutrients = JSON.stringify({
    food_id: 'food-banana', nutrient: 'a', working: 0, snapshot: 5,
  });
  const confirmations = [
    JSON.stringify({ food_id: 'food-banana', field: 'glycemicIndex' }),
    JSON.stringify({ food_id: 'food-banana', field: 'a' }),
  ].join('\n');
  writeFileSync(join(exportDir, 'foods.jsonl'), foods);
  writeFileSync(join(exportDir, 'food_nutrients.jsonl'), nutrients);
  writeFileSync(join(exportDir, 'food_confirmations.jsonl'), confirmations);
  writeFileSync(join(exportDir, 'library_exercises.jsonl'), exercises);
  writeFileSync(join(exportDir, 'product_categories.jsonl'), categories);
  counts.foods = 53;
  counts.food_nutrients = 1;
  counts.food_confirmations = 2;
  counts.library_exercises = 1;
  counts.product_categories = 1;
  const seeds = requiredSeeds.map((name) => ({
    Name: name,
    Raw: name === 'seed/peptide-guide.json' ? '{"Gaps":[]}' : '{}',
  }));
  const seedDigests: Record<string, string> = {};
  seeds.forEach((seed) => {
    seedDigests[seed.Name] = digest(seed.Raw);
  });
  const jsonl: Record<string, string> = {};
  catalogTables.forEach((name) => {
    jsonl[name] = digest(readFileSync(join(exportDir, `${name}.jsonl`)));
  });
  writeFileSync(join(exportDir, 'complete.json'), JSON.stringify({
    Version: 1, Tables: catalogTables, Counts: counts, JSONL: jsonl, Seeds: seedDigests,
  }));
  writeFileSync(join(exportDir, 'seeds.json'), JSON.stringify(seeds));
}

function writeLakeFixture(): LakeFixture {
  const root = mkdtempSync(join(tmpdir(), 'lake-console-'));
  const exportDir = mkdtempSync(join(tmpdir(), 'lake-export-'));
  const guard = join(root, 'guard');
  writeFileSync(guard, 'forbidden-reference\n');
  writeCompleteExport(exportDir);
  const fixturePageDelayMs = 1500;
  const pages = createServer((request, response) => {
    if (request.url === '/robots.txt') {
      response.end('User-agent: *\nAllow: /\n');
      return;
    }
    setTimeout(() => {
      response.end('<table><tr><td>Banana, raw</td><td>glycemic index 51</td></tr></table>');
    }, fixturePageDelayMs);
  });
  pages.listen(18742, '127.0.0.1');
  pages.on('error', () => {
    throw new Error('local crawl fixture failed to bind');
  });
  const sourceUrl = 'http://127.0.0.1:18742/banana';
  const carrotUrl = 'http://carrot.test/carrot';
  const laterUrl = 'http://127.0.0.1:18742/spinach';
  const peruUrl = 'http://127.0.0.1:18742/peru';
  const seeds = join(root, 'seeds');
  writeFileSync(seeds, `${sourceUrl}\nhttp://127.0.0.1:18742/carrot\n`);
  const run = join(root, 'run-1');
  mkdirSync(run);
  mkdirSync(join(root, 'collect'));
  mkdirSync(join(root, 'releases'), { recursive: true });
  writeFileSync(join(root, 'collect', 'cited.json'), '[]\n');
  const findingId = 'find-banana-1';
  const rejectId = 'find-banana-2';
  const finding = (id: string, value: string) => JSON.stringify({
    finding_id: id,
    food_id: 'food-banana',
    field: 'glycemic_index',
    value,
    span: `glycemic index ${value}`,
    source: 'gi-table',
    class: 'table',
    rank: 'table',
    locator: 'abc',
    food: 'Banana',
    preparation: '',
    source_food: 'Banana',
    source_preparation: '',
    relevance: 'same-food-same-preparation',
    state: 'pending',
    band: 'low',
    catalog_value: '',
    confront: 'gap',
    portion_grams: '100',
    available_cho: '20',
    glycemic_load: '10,2',
    source_food: 'Banana, prata',
  });
  writeFileSync(join(run, 'judgments.jsonl'), `${JSON.stringify({
    finding_id: findingId,
    relevance: 'same-food-same-preparation',
    rank_ok: true,
    flag: 'accept-candidate',
    reason: 'span and identity',
  })}\n${JSON.stringify({
    finding_id: rejectId,
    relevance: 'same-food-same-preparation',
    rank_ok: true,
    flag: 'accept-candidate',
    reason: 'span and identity',
  })}\n`);
  writeFileSync(join(run, 'findings.jsonl'), `${finding(findingId, '51')}\n${finding(rejectId, '52')}\n${JSON.stringify({
    finding_id: 'find-carrot-1',
    food_id: 'food-carrot',
    field: 'glycemic_index',
    value: '47',
    span: 'glycemic index 47',
    source: 'gi-carrot',
    class: 'table',
    rank: 'table',
    locator: 'def',
    food: 'Cenoura',
    preparation: '',
    source_food: 'Cenoura',
    source_preparation: '',
    relevance: 'same-food-same-preparation',
    state: 'pending',
  })}\n`);
  const extraFindings = Array.from({ length: 51 }, (_, index) => finding(`find-page-${index + 1}`, '40')).join('\n');
  writeFileSync(join(run, 'findings.jsonl'), `${readFileSync(join(run, 'findings.jsonl'), 'utf8')}\n${JSON.stringify({
    finding_id: 'find-banana-name',
    food_id: 'food-banana',
    field: 'scientific_name',
    value: 'Musa',
    span: 'Musa spp',
    source: 'gi-table',
    class: 'table',
    rank: 'table',
    locator: 'abc',
    food: 'Banana',
    preparation: '',
    source_food: 'Banana',
    source_preparation: '',
    relevance: 'same-food-same-preparation',
    state: 'pending',
  })}\n${JSON.stringify({
    finding_id: 'find-sib-gi',
    food_id: 'food-banana',
    field: 'glycemic_index',
    value: '40',
    span: 'glycemic index 40',
    source: 'gi-table',
    class: 'table',
    rank: 'table',
    locator: 'sib',
    food: 'Banana',
    preparation: '',
    source_food: 'Irmãos GI',
    source_preparation: '',
    relevance: 'same-food-same-preparation',
    state: 'pending',
  })}\n${JSON.stringify({
    finding_id: 'find-sib-name',
    food_id: 'food-banana',
    field: 'scientific_name',
    value: 'Musa',
    span: 'Musa',
    source: 'gi-table',
    class: 'table',
    rank: 'table',
    locator: 'sib',
    food: 'Banana',
    preparation: '',
    source_food: 'Irmãos GI',
    source_preparation: '',
    relevance: 'same-food-same-preparation',
    state: 'pending',
  })}\n${JSON.stringify({
    finding_id: 'find-138',
    food_id: 'food-banana',
    field: 'glycemic_index',
    value: '138',
    span: 'glycemic index 138',
    source: 'gi-table',
    class: 'table',
    rank: 'table',
    locator: 'abc',
    food: 'Banana',
    preparation: '',
    source_food: 'Banana',
    source_preparation: '',
    relevance: 'same-food-same-preparation',
    state: 'pending',
  })}\n${extraFindings}\n${JSON.stringify({
    finding_id: 'find-fly',
    food_id: '',
    field: 'steps.0',
    value: '',
    span: '',
    source: 'tr-fly',
    class: '',
    rank: '',
    locator: '',
    food: '',
    preparation: '',
    source_food: '',
    source_preparation: '',
    relevance: '',
    state: 'pending',
    family: 'exercise',
    record: 'Agachamento',
    record_id: 'ex-squat',
    source_lang: 'pt',
    target_lang: 'en',
    source_text: 'Fique em pe',
    proposed: 'fly fly fly',
  })}\n`);
  writeFileSync(join(run, 'gaps.jsonl'), `${JSON.stringify({
    food_id: 'food-banana', field: 'glycemic_index', reason: 'robots',
  })}\n`);
  writeFileSync(join(run, 'complete.json'), '{"ok":true}\n');
  const refusedUrl = 'https://encyclopedia.test/gi';
  const locators: Record<string, string> = {
    abc: sourceUrl,
    def: carrotUrl,
    enc: refusedUrl,
    sib: sourceUrl,
  };
  const storedRows = Array.from({ length: 51 }, (_, index) => {
    const locator = index === 0 ? 'abc' : `row-${index}`;
    if (index !== 0) {
      locators[locator] = sourceUrl;
    }
    return JSON.stringify({
      kind: 'gi-table',
      source_food: index === 0 ? 'Banana, prata' : `Linha ${index + 1}`,
      glycemic_index: '51',
      portion_grams: '100',
      available_cho: '20',
      glycemic_load: '10,2',
      matched: index === 0,
      food_id: index === 0 ? 'food-banana' : '',
      span: `Banana ${index + 1}`,
      locator,
    });
  });
  writeFileSync(join(run, 'source_rows.jsonl'), `${storedRows.join('\n')}\n${JSON.stringify({
    kind: 'cho-table',
    source_food: 'Banana medida',
    household: '1 unidade',
    carbohydrate: '20',
    calories: '80',
    matched: true,
    food_id: 'food-banana',
    span: 'Banana CHO',
    locator: 'abc',
  })}\n${JSON.stringify({
    kind: 'gi-table',
    source_food: 'Irmãos GI',
    glycemic_index: '40',
    scientific_name: 'Musa',
    matched: true,
    food_id: 'food-banana',
    span: 'siblings',
    locator: 'sib',
  })}\n${JSON.stringify({
    kind: 'gi-table',
    source_food: 'Cenoura',
    glycemic_index: '47',
    matched: false,
    food_id: 'food-carrot',
    span: 'carrot',
    locator: 'def',
  })}\n`);
  writeFileSync(join(run, 'confront.jsonl'), `${JSON.stringify({
    food_id: 'food-banana',
    field: 'glycemic_index',
    source_value: '51',
    export_value: '',
    result: 'gap',
    locator: 'abc',
  })}\n`);
  writeFileSync(join(run, 'findings.jsonl'), `${readFileSync(join(run, 'findings.jsonl'), 'utf8')}\n${JSON.stringify({
    finding_id: 'find-encyclopedia-1',
    food_id: 'food-banana',
    field: 'glycemic_index',
    value: '38',
    span: 'GI 38',
    source: 'gi-community',
    class: 'refuse',
    rank: 'community',
    locator: 'enc',
    food: 'Banana',
    preparation: '',
    source_food: 'Banana',
    source_preparation: '',
    relevance: 'same-food-same-preparation',
    state: 'pending',
  })}\n`);
  writeFileSync(join(run, 'locators.json'), `${JSON.stringify(locators)}\n`);
  writeFileSync(join(run, 'judgments.jsonl'), `${readFileSync(join(run, 'judgments.jsonl'), 'utf8')}${JSON.stringify({
    finding_id: 'find-encyclopedia-1',
    relevance: 'same-food-same-preparation',
    rank_ok: false,
    flag: 'flagged',
    reason: 'encyclopedia',
  })}\n`);
  const runLater = join(root, 'run-2');
  mkdirSync(runLater);
  writeFileSync(join(runLater, 'kind.json'), '{"kind":"crawl"}\n');
  writeFileSync(join(runLater, 'findings.jsonl'), '');
  writeFileSync(join(runLater, 'gaps.jsonl'), `${JSON.stringify({
    food_id: 'food-banana', field: 'glycemic_index', reason: 'robots',
  })}\n`);
  writeFileSync(join(runLater, 'complete.json'), '{"ok":true}\n');
  const incomplete = join(root, 'run-incomplete');
  mkdirSync(incomplete);
  writeFileSync(join(incomplete, 'kind.json'), '{"kind":"crawl"}\n');
  writeFileSync(join(incomplete, 'gaps.jsonl'), '');
  writeFileSync(join(incomplete, 'findings.jsonl'), '');
  writeFileSync(join(root, 'sources.jsonl'), `${JSON.stringify({ host: '127.0.0.1:18742', url: sourceUrl })}\n${JSON.stringify({ host: 'carrot.test', url: carrotUrl })}\n${JSON.stringify({ host: '127.0.0.1:18742', url: peruUrl })}\n`);
  writeFileSync(join(root, 'source-class'), '127.0.0.1 table\ncarrot.test table\nencyclopedia.test refuse\n');
  const ui = spawnSync('bun', ['run', '--filter', '@x-nurse/lake-console', 'build'], {
    cwd: nurseRoot, encoding: 'utf8',
  });
  if (ui.status !== 0) {
    throw new Error(ui.stderr || ui.stdout || 'lake console build failed');
  }
  const bin = join(root, 'lake');
  const built = spawnSync('go', ['build', '-o', bin, './cmd/lake'], {
    cwd: extractRoot, encoding: 'utf8',
  });
  if (built.status !== 0) {
    throw new Error(built.stderr || 'lake build failed');
  }
  const builtRun = spawnSync(bin, ['build', exportDir, root, guard], { encoding: 'utf8' });
  if (builtRun.status !== 0) {
    throw new Error(builtRun.stderr || builtRun.stdout || 'catalog build failed');
  }
  const buildRun = builtRun.stdout.trim().split('/').pop() ?? '';
  const promoted = spawnSync(bin, ['promote', builtRun.stdout.trim(), join(root, 'releases')], { encoding: 'utf8' });
  if (promoted.status !== 0) {
    throw new Error(promoted.stderr || promoted.stdout || 'catalog promote failed');
  }
  const releaseId = promoted.stdout.trim().split('/').pop() ?? '';
  const seedPath = join(root, 'releases', releaseId, 'seed', 'peptide-guide.json');
  spawnSync('chmod', ['u+w', seedPath]);
  writeFileSync(seedPath, '[{"name":"Banana","kind":"food"}]\n');
  return {
    root,
    exportDir,
    guard,
    bin,
    findingId,
    rejectId,
    buildRun,
    releaseId,
    seeds,
    sourceUrl,
    carrotUrl,
    laterUrl,
    peruUrl,
    outOfRangeId: 'find-138',
    repeatId: 'find-fly',
    encyclopediaId: 'find-encyclopedia-1',
    classFile: join(root, 'source-class'),
    pages,
  };
}

async function waitForConsole(url: string): Promise<void> {
  const deadline = Date.now() + 10_000;
  /* eslint-disable no-await-in-loop -- poll until the local console answers */
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok || response.status === 303 || response.status === 302) {
        return;
      }
    } catch {
      await new Promise((resolve) => {
        setTimeout(resolve, 100);
      });
    }
  }
  /* eslint-enable no-await-in-loop */
  throw new Error('console did not start');
}

async function openConsole(page: import('@playwright/test').Page): Promise<void> {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Painel', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Entrar', exact: true })).toHaveCount(0);
  await expect(page.getByLabel('Segredo local')).toHaveCount(0);
}

test.describe('039 lake console', () => {
  let child: ChildProcess | undefined;
  let fixture: LakeFixture;

  test.beforeAll(async () => {
    // UI build plus Go build can exceed the default 30s hook budget.
    if (!existsSync(extractRoot)) {
      throw new Error(`missing extract worktree ${extractRoot}`);
    }
    fixture = writeLakeFixture();
    child = spawn(fixture.bin, ['console', fixture.root, fixture.guard], {
      env: {
        ...process.env,
        LAKE_CONSOLE_SECRET: secret,
        LAKE_CONSOLE_ADDR: `127.0.0.1:${port}`,
        LAKE_EXPORT: fixture.exportDir,
        LAKE_CONSOLE_OPERATOR: 'owner',
        LAKE_CONSOLE_UI: uiRoot,
        LAKE_CRAWL_LOCAL: '1',
        LAKE_CONSOLE_ALLOW_LOCAL: '1',
        LAKE_TRANSLATE_FIXTURE: '1',
        LAKE_GI_SEEDS: fixture.seeds,
        LAKE_PUBLIC_HOSTS: '127.0.0.1',
        LAKE_GI_SOURCE_CLASS: fixture.classFile,
      },
      stdio: 'pipe',
      detached: true,
    });
    await waitForConsole(`http://127.0.0.1:${port}/`);
    await waitForConsole('http://127.0.0.1:18742/banana');
    await waitForConsole('http://127.0.0.1:18742/carrot');
    spawnSync('sqlite3', [
      join(fixture.root, 'manager.sqlite'),
      "INSERT INTO jobs (id, action, status, pid, started, finished, error, payload) VALUES ('job-failed', 'crawl', 'failed', 0, '2026-12-27T12:00:00Z', '2026-12-27T12:01:00Z', 'web search not configured', '');",
    ]);
  }, 120_000);

  test.afterAll(() => {
    const listed = spawnSync('sqlite3', [
      join(fixture.root, 'manager.sqlite'),
      'SELECT pid FROM jobs WHERE pid > 0;',
    ], { encoding: 'utf8' });
    (listed.stdout ?? '').split('\n').forEach((line) => {
      const pid = Number(line.trim());
      if (pid <= 0) {
        return;
      }
      try {
        process.kill(-pid, 'SIGTERM');
      } catch {
        try {
          process.kill(pid, 'SIGTERM');
        } catch {
          // The worker already exited.
        }
      }
    });
    if (child?.pid !== undefined) {
      try {
        process.kill(-child.pid, 'SIGTERM');
      } catch {
        child.kill('SIGTERM');
      }
    }
    fixture.pages.close();
    spawnSync('pkill', ['-f', fixture.root]);
  });

  test('039/AC-008.1 AC-016.1 AC-016.3 AC-020.1 panel, runs, findings, sources, jobs, and food are reachable', async ({ page }) => {
    await openConsole(page);
    await expect(page.getByRole('button', { name: 'Abrir console' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Painel' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Execuções' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Achados', exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Fontes' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Trabalhos' })).toBeVisible();
    await page.getByRole('link', { name: 'Execuções' }).click();
    await expect(page.getByRole('heading', { name: 'Execuções', exact: true })).toBeVisible();
    await page.getByRole('link', { name: 'Achados', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Banana' }).first()).toBeVisible();
    await page.getByRole('link', { name: 'Fontes' }).click();
    await expect(page.getByRole('heading', { name: 'Fontes', exact: true })).toBeVisible();
    await page.getByRole('link', { name: 'Trabalhos' }).click();
    await expect(page.getByRole('heading', { name: 'Trabalhos', exact: true })).toBeVisible();
    await expect(page.locator('form')).toHaveCount(0);
    await page.goto('/foods/food-banana');
    await expect(page.getByText('não oferece substituição')).toBeVisible();
    await page.getByRole('link', { name: 'Evidências' }).click();
    await expect(page.getByRole('heading', { name: 'Evidências', exact: true })).toBeVisible();
    await page.getByRole('link', { name: 'Dados' }).click();
    await expect(page.getByRole('heading', { name: 'Dados', exact: true })).toBeVisible();
  });

  test('039/AC-005.3 reject without a reason is refused', async ({ page }) => {
    await openConsole(page);
    await page.goto(`/findings/${fixture.findingId}`);
    await expect(page.getByText('Sinal: candidato a aceite')).toBeVisible();
    await expect(page.getByText('Rank: tabela')).toBeVisible();
    await expect(page.getByText('Relevância: mesmo alimento e mesmo preparo')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Aprovar este achado' })).toBeVisible();
    await expect(page.getByLabel('Motivo da rejeição')).toBeVisible();
    await expect(page.locator('input[type="checkbox"]')).toHaveCount(0);
    await expect(page.getByText('Estado: pendente')).toBeVisible();
    await page.getByRole('button', { name: 'Rejeitar este achado' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Rejeitar este achado' }).click();
    await expect(page.getByRole('heading', { name: 'Achado', exact: true })).toBeVisible();
  });

  test('039/AC-005.2 reject with a reason stores the decision', async ({ page }) => {
    await openConsole(page);
    await page.goto(`/findings/${fixture.rejectId}`);
    await page.getByLabel('Motivo da rejeição').fill('preparo diferente');
    await page.getByRole('button', { name: 'Rejeitar este achado' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Rejeitar este achado' }).click();
    await expect(page.getByRole('heading', { name: 'Achados', exact: true })).toBeVisible();
    await page.goto('/foods/food-banana');
    await expect(page.getByRole('table').getByText('rejeitado')).toBeVisible();
  });

  test('039/AC-005.1 approve stores the decision', async ({ page }) => {
    await openConsole(page);
    await page.goto(`/findings/${fixture.findingId}`);
    await page.getByRole('button', { name: 'Aprovar este achado' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Aprovar este achado' }).click();
    await expect(page.getByRole('heading', { name: 'Achados', exact: true })).toBeVisible();
    await page.goto('/foods/food-banana');
    await expect(page.getByRole('table').getByText('aprovado')).toBeVisible();
  });

  test('039/AC-017.1 AC-020.2 AC-020.3 jobs lists named lake actions on visible objects', async ({ page }) => {
    await openConsole(page);
    await expect(page.getByRole('heading', { name: 'Exportação carregada', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Buscar dados nas fontes adicionadas' }).first()).toBeVisible();
    await expect(page.locator('form')).toHaveCount(0);
    await expect(page.locator('select')).toHaveCount(0);
    await page.getByRole('button', { name: 'Buscar dados nas fontes adicionadas' }).first().click();
    await page.getByRole('dialog').getByRole('button', { name: 'Buscar dados nas fontes adicionadas' }).click();
    await expect(page.getByText('Nenhuma busca de índices em andamento.').first()).toBeVisible({ timeout: 20_000 });
    await page.getByRole('link', { name: 'Trabalhos' }).click();
    await expect(page.getByRole('cell', { name: 'busca de índices', exact: true }).first()).toBeVisible();
    await page.getByRole('link', { name: 'Painel' }).click();
    await page.getByRole('link', { name: 'Trabalhos' }).click();
    await expect(page.getByRole('button', { name: 'Montar o lake desta exportação' }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Verificar esta execução' }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Coletar página citada' }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Buscar dados nas fontes adicionadas' }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Buscar neste alimento' }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Consultar o índice deste alimento' }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Promover esta execução' }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Restaurar esta release' }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Banana' }).first()).toBeVisible();
    await expect(page.locator('select')).toHaveCount(0);
    await expect(page.locator('form')).toHaveCount(0);
  });

  test('039/AC-021.1 AC-021.2 AC-021.3 AC-021.4 AC-021.6 AC-021.7 Dados shows deposited catalog rows', async ({ page }) => {
    await openConsole(page);
    await page.getByRole('link', { name: 'Dados' }).click();
    await expect(page.getByRole('heading', { name: 'Dados', exact: true })).toBeVisible();
    await expect(page.getByText(fixture.exportDir)).toBeVisible();
    await expect(page.locator('form')).toHaveCount(0);
    await page.getByRole('button', { name: 'Alimentos', exact: true }).click();
    await expect(page.getByRole('cell', { name: 'Banana', exact: true })).toBeVisible();
    await expect(page.getByText(fixture.exportDir)).toBeVisible();
    await page.getByRole('button', { name: 'Abrir' }).first().click();
    await expect(page.getByRole('heading', { name: 'Registro', exact: true })).toBeVisible();
    await expect(page.getByRole('cell', { name: 'Banana', exact: true }).first()).toBeVisible();
    await page.goto('/dados/export/glossary_terms');
    await expect(page.getByText('Esta família não tem linhas.')).toBeVisible();
    await page.goto(`/dados/run/${fixture.buildRun}`);
    await expect(page.getByText('Montagem do lake')).toBeVisible();
    await page.getByRole('button', { name: 'Prata' }).click();
    await expect(page.getByRole('cell', { name: 'nutrient.a' }).first()).toBeVisible();
    await expect(page.getByRole('cell', { name: 'snapshot do catálogo' }).first()).toBeVisible();
    await expect(page.getByText('Montagem do lake')).toBeVisible();
    await page.goto(`/dados/run/${fixture.buildRun}/quality`);
    await expect(page.getByRole('cell', { name: 'Índice glicêmico' }).first()).toBeVisible();
    await page.goto(`/dados/release/${fixture.releaseId}/gold`);
    await expect(page.getByText('Release de ouro')).toBeVisible();
    await expect(page.getByRole('cell', { name: '0' }).first()).toBeVisible();
    await expect(page.locator('form')).toHaveCount(0);
    await expect(page.locator('input')).toHaveCount(0);
  });

  test('039/AC-022.1 AC-022.4 AC-022.5 AC-023.1 AC-023.2 AC-024.1 AC-024.2 AC-024.5 AC-024.6 panel shows indicators and crawler buttons', async ({ page }) => {
    await openConsole(page);
    await expect(page.getByText('Este painel mostra as lacunas do catálogo')).toBeVisible();
    await expect(page.getByText('Nenhum trabalho de aprimoramento em andamento').first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Buscar dados nas fontes adicionadas' }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Parar busca de índices' }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Traduzir os textos que faltam' }).first()).toBeVisible();
    await expect(page.getByText('Pendentes').first()).toBeVisible();
    await expect(page.getByText('Aprovados').first()).toBeVisible();
    await expect(page.getByText('Rejeitados').first()).toBeVisible();
    await expect(page.getByText('Lacunas de índice glicêmico').first()).toBeVisible();
    await expect(page.getByText('Achados por estado')).toBeVisible();
    const pendingChart = page.getByText(/^Pendentes: \d+$/);
    await expect(pendingChart).toBeVisible();
    const pendingTotal = Number((await pendingChart.textContent())?.replace('Pendentes: ', ''));
    expect(pendingTotal).toBeGreaterThan(50);
    await expect(page.getByText(fixture.buildRun)).toHaveCount(0);
    await page.getByRole('link', { name: 'Execuções' }).click();
    await expect(page.getByText('Estas são as execuções do lake')).toBeVisible();
    await expect(page.getByText('Montagem do lake').first()).toBeVisible();
    await page.getByRole('link', { name: 'Achados', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Banana' }).first()).toBeVisible();
    await page.goto('/foods/food-banana');
    await expect(page.getByText('51').first()).toBeVisible();
    await page.getByRole('link', { name: 'Fontes' }).click();
    await expect(page.getByText('Estas são as fontes lidas pela busca de índices')).toBeVisible();
    await page.getByRole('link', { name: 'Evidências' }).click();
    await expect(page.getByText('Estas são as evidências aprovadas')).toBeVisible();
  });

  test('039/AC-023.4 AC-023.5 AC-024.4 data names families in Portuguese and charts catalog families', async ({ page }) => {
    await openConsole(page);
    await page.getByRole('link', { name: 'Dados' }).click();
    await expect(page.getByText('Estes são os dados depositados no lake')).toBeVisible();
    await expect(page.getByText('Famílias do catálogo')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Alimentos', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'foods' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Montagem do lake' })).toBeVisible();
    await expect(page.getByText(fixture.buildRun)).toHaveCount(0);
  });

  test('039/AC-025.1 AC-025.2 AC-025.3 console uses the product operator frame', async ({ page }) => {
    await openConsole(page);
    await expect(page.getByText('X-Coach').first()).toBeVisible();
    await expect(page.getByRole('link', { name: 'Painel' })).toBeVisible();
    await expect(page.getByText('Pendentes').first()).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Achados por estado', exact: true })).toBeVisible();
    await page.getByRole('link', { name: 'Execuções' }).click();
    await expect(page.getByRole('heading', { name: 'Execuções', exact: true })).toBeVisible();
    await page.getByRole('link', { name: 'Achados', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Achados', exact: true })).toBeVisible();
    await page.getByRole('link', { name: 'Trabalhos' }).click();
    await expect(page.getByRole('heading', { name: 'Trabalhos', exact: true })).toBeVisible();
    await page.getByRole('link', { name: 'Dados' }).click();
    await expect(page.getByRole('heading', { name: 'Dados', exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Painel' })).toBeVisible();
  });

  test('039/AC-026.1 AC-026.2 AC-026.3 AC-026.4 crawler controls, catalog rows, and quality gaps stay visible', async ({ page }) => {
    await openConsole(page);
    await page.getByRole('link', { name: 'Dados' }).click();
    await expect(page.getByRole('button', { name: 'Buscar dados nas fontes adicionadas' }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Parar busca de índices' }).first()).toBeVisible();
    const familyTable = page.locator('table').filter({
      has: page.getByRole('columnheader', { name: 'Abrir família' }),
    });
    await expect(familyTable.getByRole('row').nth(1)).toContainText('Alimentos');
    await expect(page.getByRole('button', { name: 'Alimentos', exact: true })).toBeVisible();
    await expect(page.getByText('Lacunas de índice glicêmico').first()).toBeVisible();
    await page.getByRole('button', { name: 'Alimentos', exact: true }).click();
    await expect(page.getByRole('columnheader', { name: 'Nome' })).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Alimento' })).toHaveCount(0);
    await expect(page.getByRole('cell', { name: 'Banana', exact: true })).toBeVisible();
    await page.getByRole('link', { name: 'Dados' }).click();
    await expect(page.getByRole('cell', { name: 'Banana' }).first()).toBeVisible();
    await expect(page.getByRole('cell', { name: 'Índice glicêmico' }).first()).toBeVisible();
    await expect(page.getByRole('cell', { name: 'vazio' }).first()).toBeVisible();
    await page.getByRole('link', { name: 'Painel' }).click();
    await expect(page.getByText('Lacunas de índice glicêmico').first()).toBeVisible();
    await expect(page.getByRole('cell', { name: 'Banana' }).first()).toBeVisible();
  });

  test('039/AC-027.1 AC-027.4 AC-027.5 AC-027.7 panel names web search and lists fixture source', async ({ page }) => {
    await openConsole(page);
    await expect(page.getByRole('button', { name: 'Buscar dados nas fontes adicionadas' }).first()).toBeVisible();
    const panelSources = page.locator('section').filter({
      has: page.getByRole('heading', { name: 'Fontes de busca', exact: true }),
    });
    await expect(panelSources.getByRole('cell', { name: /127\.0\.0\.1/ })).toHaveCount(1);
    await expect(panelSources.getByRole('cell', { name: fixture.sourceUrl })).toHaveCount(0);
    await page.getByRole('link', { name: 'Fontes' }).click();
    await expect(page.getByRole('cell', { name: fixture.sourceUrl }).first()).toBeVisible();
    await expect(page.getByRole('cell', { name: fixture.carrotUrl }).first()).toBeVisible();
    await page.getByRole('link', { name: 'Painel' }).click();
    await page.getByRole('link', { name: 'Trabalhos' }).click();
    await expect(page.getByRole('button', { name: 'Banana' }).first()).toBeVisible();
    await page.getByRole('button', { name: 'Buscar dados nas fontes adicionadas' }).first().click();
    await page.getByRole('dialog').getByRole('button', { name: 'Buscar dados nas fontes adicionadas' }).click();
    await expect(page.getByText('Nenhuma busca de índices em andamento.').first()).toBeVisible({ timeout: 20_000 });
    await page.getByRole('link', { name: 'Execuções' }).click();
    await expect(page.getByText('Busca de índices glicêmicos').first()).toBeVisible();
    const crawlRow = page.getByRole('row').filter({ hasText: 'Busca de índices glicêmicos' }).first();
    await expect(crawlRow.getByRole('button', { name: 'Verificar esta execução' })).toHaveCount(0);
    await expect(crawlRow.getByRole('button', { name: 'Promover esta execução' })).toHaveCount(0);
  });

  test('039/AC-027.2 AC-027.6 crawl finding and gap show food name and source URL', async ({ page }) => {
    await openConsole(page);
    await page.goto('/foods/food-banana');
    await expect(page.getByText(fixture.sourceUrl).first()).toBeVisible();
    await page.getByRole('row').filter({ hasText: fixture.sourceUrl })
      .getByRole('button').first()
      .click();
    await expect(page.getByText(`Fonte: ${fixture.sourceUrl}`)).toBeVisible();
    await page.getByRole('link', { name: 'Fontes' }).click();
    await expect(page.getByText(fixture.sourceUrl).first()).toBeVisible();
    await page.getByRole('link', { name: 'Execuções' }).click();
    await expect(page.getByText('Lacunas desta busca')).toBeVisible();
  });

  test('039/AC-028.1 AC-028.5 panel has two search buttons and lists added sources', async ({ page }) => {
    await openConsole(page);
    await expect(page.getByRole('button', { name: 'Buscar e adicionar fontes' }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Buscar dados nas fontes adicionadas' }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Buscar na web os índices que faltam' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Buscar e adicionar fontes' }).first().click();
    await page.getByRole('dialog').getByRole('button', { name: 'Buscar e adicionar fontes' }).click();
    await expect(page.getByText('Nenhuma busca de índices em andamento.').first()).toBeVisible({ timeout: 20_000 });
    await page.getByRole('link', { name: 'Fontes' }).click();
    await expect(page.getByRole('columnheader', { name: /127\.0\.0\.1/ }).first()).toBeVisible();
    await expect(page.getByRole('cell', { name: fixture.sourceUrl }).first()).toBeVisible();
    await expect(page.getByRole('cell', { name: fixture.carrotUrl }).first()).toBeVisible();
  });

  test('039/AC-029.1 AC-029.2 AC-029.3 panel and sources group URLs under one host', async ({ page }) => {
    await openConsole(page);
    const panelSources = page.locator('section').filter({
      has: page.getByRole('heading', { name: 'Fontes de busca', exact: true }),
    });
    await expect(panelSources.getByRole('cell', { name: /127\.0\.0\.1/ })).toHaveCount(1);
    await expect(panelSources.getByRole('cell', { name: fixture.sourceUrl })).toHaveCount(0);
    await expect(panelSources.getByRole('cell', { name: fixture.carrotUrl })).toHaveCount(0);
    await page.getByRole('link', { name: 'Fontes' }).click();
    const searchSources = page.locator('section').filter({
      has: page.getByRole('heading', { name: 'Fontes de busca', exact: true }),
    });
    await expect(searchSources.getByRole('columnheader', { name: /127\.0\.0\.1/ })).toHaveCount(1);
    await expect(searchSources.getByRole('cell', { name: fixture.sourceUrl })).toBeVisible();
    await expect(searchSources.getByRole('cell', { name: fixture.carrotUrl })).toBeVisible();
    const findingSources = page.locator('section').filter({
      has: page.getByRole('heading', { name: 'Fontes dos achados', exact: true }),
    });
    await expect(findingSources.getByRole('columnheader', { name: /127\.0\.0\.1/ })).toHaveCount(1);
    await expect(findingSources.getByRole('cell', { name: fixture.sourceUrl })).toBeVisible();
    await expect(findingSources.getByRole('cell', { name: fixture.carrotUrl })).toBeVisible();
    const tableSource = findingSources.getByRole('row').filter({ hasText: 'gi-table' });
    const carrotSource = findingSources.getByRole('row').filter({ hasText: 'gi-carrot' });
    await expect(tableSource.getByRole('cell', { name: fixture.sourceUrl })).toBeVisible();
    await expect(carrotSource.getByRole('cell', { name: fixture.carrotUrl })).toBeVisible();
    await expect(tableSource.getByRole('cell').nth(1)).toHaveText(/^[1-9][0-9]*$/);
    await expect(carrotSource.getByRole('cell').nth(1)).toHaveText(/^[1-9][0-9]*$/);
    await expect(tableSource.getByRole('cell', { name: 'gi-table', exact: true })).toBeVisible();
    await expect(carrotSource.getByRole('cell', { name: 'gi-carrot', exact: true })).toBeVisible();
  });

  test('039/AC-029.4 a new URL joins the host already shown on the panel', async ({ page }) => {
    await openConsole(page);
    const panelSources = page.locator('section').filter({
      has: page.getByRole('heading', { name: 'Fontes de busca', exact: true }),
    });
    await expect(panelSources.getByRole('cell', { name: /127\.0\.0\.1/ })).toHaveCount(1);
    const before = await panelSources.getByText(/\d+ páginas/).innerText();
    appendFileSync(
      join(fixture.root, 'sources.jsonl'),
      `${JSON.stringify({ host: '127.0.0.1:18742', url: fixture.laterUrl })}\n`,
    );
    await expect(panelSources.getByText(/\d+ páginas/)).not.toHaveText(before, { timeout: 10_000 });
    await expect(panelSources.getByRole('cell', { name: /127\.0\.0\.1/ })).toHaveCount(1);
    await page.getByRole('link', { name: 'Fontes' }).click();
    await expect(page.getByRole('cell', { name: fixture.laterUrl })).toBeVisible({ timeout: 10_000 });
    const searchSources = page.locator('section').filter({
      has: page.getByRole('heading', { name: 'Fontes de busca', exact: true }),
    });
    await expect(searchSources.getByRole('columnheader', { name: /127\.0\.0\.1/ })).toHaveCount(1);
  });

  test('039/AC-030.1 AC-030.2 AC-030.3 compact strip names the working function', async ({ page }) => {
    await openConsole(page);
    await page.getByRole('link', { name: 'Achados', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Buscar e adicionar fontes' }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Parar busca de índices' }).first()).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Fontes de busca', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Buscar e adicionar fontes' }).first().click();
    await page.getByRole('dialog').getByRole('button', { name: 'Buscar e adicionar fontes' }).click();
    await expect(page.getByText('Busca de fontes em andamento').first()).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText('Nenhuma busca de índices em andamento.').first()).toBeVisible({ timeout: 20_000 });
    await page.getByRole('link', { name: 'Painel' }).click();
    await page.getByRole('button', { name: 'Buscar dados nas fontes adicionadas' }).first().click();
    await page.getByRole('dialog').getByRole('button', { name: 'Buscar dados nas fontes adicionadas' }).click();
    await expect(page.getByText('Alimento atual').first()).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText('Alimentos feitos').first()).toBeVisible();
    await expect(page.getByText('Alimentos na fila').first()).toBeVisible();
    await expect(page.getByText('Páginas lidas').first()).toBeVisible();
    await expect(page.getByText('Achados escritos').first()).toBeVisible();
    await expect(page.getByText('Lacunas registradas').first()).toBeVisible();
    await expect(page.getByLabel('Progresso da busca de índices').first()).toBeVisible();
    await expect(page.getByText('Nenhuma busca de índices em andamento.').first()).toBeVisible({ timeout: 20_000 });
  });

  test('039/AC-031.1 AC-031.2 AC-031.3 lists page, filter, and search', async ({ page }) => {
    await openConsole(page);
    await page.getByRole('link', { name: 'Achados', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Banana' }).first()).toBeVisible();
    await page.goto('/foods/food-banana');
    await expect(page.getByText(/Mostrando 1–50 de /)).toBeVisible();
    await page.getByRole('button', { name: 'Próxima página' }).click();
    await expect(page.getByText(/Mostrando 51–/)).toBeVisible();
    await page.getByRole('link', { name: 'Achados', exact: true }).click();
    await expect(page.getByRole('tab', { name: /Alimentos/ })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByText('fly fly fly')).toHaveCount(0);
    await page.getByRole('link', { name: 'Trabalhos' }).click();
    await page.getByLabel('Buscar alimento').fill('Banana');
    await expect(page.getByRole('button', { name: 'Banana' }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Alimento 1', exact: true })).toHaveCount(0);
  });

  test('039/AC-032.1 AC-032.2 AC-032.3 AC-032.4 finding page refuses GI 138 and marks a repeat', async ({ page }) => {
    await openConsole(page);
    await page.goto(`/findings/${fixture.outOfRangeId}`);
    await expect(page.getByText('Trecho: glycemic index 138')).toBeVisible();
    await expect(page.getByRole('link', { name: fixture.sourceUrl })).toBeVisible();
    await expect(page.getByText('Valor fora da faixa de 0 a 100.')).toBeVisible();
    await page.getByRole('button', { name: 'Aprovar este achado' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Aprovar este achado' }).click();
    await expect(page.getByText('Índice glicêmico fora da faixa de 0 a 100.')).toBeVisible();
    await expect(page.getByText('Estado: pendente')).toBeVisible();
    await page.goto('/foods/food-banana');
    await expect(page.getByRole('columnheader', { name: 'Valor' })).toBeVisible();
    await expect(page.getByRole('button', { name: '51' }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: '52' }).first()).toBeVisible();
    await page.goto(`/findings/${fixture.repeatId}`);
    await expect(page.getByText('A proposta repete a mesma palavra três ou mais vezes seguidas.')).toBeVisible();
  });

  test('039/AC-033.1 AC-033.2 runs name complete state and jobs show failure in Portuguese', async ({ page }) => {
    await openConsole(page);
    await page.getByRole('link', { name: 'Execuções' }).click();
    await expect(page.getByRole('cell', { name: 'Completa' }).first()).toBeVisible();
    await expect(page.getByRole('cell', { name: 'Incompleta' }).first()).toBeVisible();
    await page.getByRole('link', { name: 'Trabalhos' }).click();
    await expect(page.getByRole('columnheader', { name: 'Início' })).toBeVisible();
    await expect(page.getByText('A busca na web não está configurada neste console.')).toBeVisible();
  });

  test('039/AC-034.1 AC-034.2 AC-034.3 AC-034.4 evidence, catalog names, back, and seed table', async ({ page }) => {
    await openConsole(page);
    await page.goto(`/findings/${fixture.findingId}`);
    await expect(page.getByRole('heading', { name: 'Achado', exact: true })).toBeVisible();
    if (await page.getByRole('button', { name: 'Aprovar este achado' }).count() > 0) {
      await page.getByRole('button', { name: 'Aprovar este achado' }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Aprovar este achado' }).click();
      await expect(page.getByRole('heading', { name: 'Achados', exact: true })).toBeVisible();
    } else {
      await expect(page.getByText('Estado: aprovado')).toBeVisible();
    }
    await page.getByRole('link', { name: 'Evidências' }).click();
    await expect(page.getByRole('cell', { name: fixture.sourceUrl }).first()).toBeVisible();
    await expect(page.getByRole('cell', { name: 'glycemic index 51' }).first()).toBeVisible();
    await page.getByRole('link', { name: 'Dados' }).click();
    await page.goto(`/dados/run/${fixture.buildRun}/silver`);
    await expect(page.getByRole('cell', { name: 'Banana' }).first()).toBeVisible();
    await page.getByRole('button', { name: 'Abrir' }).first().click();
    await expect(page.getByRole('cell', { name: 'Campo', exact: true })).toBeVisible();
    await expect(page.getByRole('cell', { name: 'Estado', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Voltar' }).click();
    await page.goto('/dados/export/foods/0');
    await expect(page.getByRole('cell', { name: 'Nome em português' })).toBeVisible();
    await page.getByRole('button', { name: 'Voltar' }).click();
    await expect(page.getByRole('heading', { name: 'Alimentos', exact: true, level: 1 })).toBeVisible();
    await page.goto(`/dados/release/${fixture.releaseId}/seed/${encodeURIComponent('seed/peptide-guide.json')}`);
    await expect(page.getByRole('cell', { name: 'Banana' })).toBeVisible();
  });

  test('039/AC-035.1 reload restores the session without the secret form', async ({ page }) => {
    await openConsole(page);
    await page.route('**/api/snapshot', async (route) => {
      await new Promise((resolve) => {
        setTimeout(resolve, 400);
      });
      await route.continue();
    });
    await page.reload();
    await expect(page.getByText('Restaurando a sessão.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Entrar', exact: true })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Painel', exact: true })).toBeVisible();
  });

  test('039/AC-036.1 empty reject reason is refused in Portuguese', async ({ page }) => {
    await openConsole(page);
    await page.goto('/findings/find-page-1');
    await page.getByRole('button', { name: 'Rejeitar este achado' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Rejeitar este achado' }).click();
    await expect(page.getByText('Motivo da rejeição exigido.')).toBeVisible();
    await expect(page.getByText('Estado: pendente')).toBeVisible();
  });

  test('039/AC-037.1 a source URL that does not name a queued food is marked', async ({ page }) => {
    await openConsole(page);
    await page.getByRole('link', { name: 'Fontes' }).click();
    const peru = page.getByRole('row').filter({ hasText: fixture.peruUrl });
    await expect(peru.getByText('Não é artigo de alimento')).toBeVisible();
    await expect(page.getByRole('cell', { name: fixture.peruUrl })).toBeVisible();
  });

  test('041/AC-013.4 AC-013.6 AC-013.7 translation starts from the console and data shows exercise steps', async ({ page }) => {
    await openConsole(page);
    await expect(page.getByText('Lacunas de idioma nesta exportação')).toBeVisible();
    await expect(page.getByText('Qwen de tradução: pronto')).toBeVisible();
    await page.getByRole('button', { name: 'Traduzir os textos que faltam' }).first().click();
    await page.getByRole('dialog').getByRole('button', { name: 'Traduzir os textos que faltam' }).click();
    await expect(page.getByText('Nenhuma tradução em andamento.').first()).toBeVisible({ timeout: 20_000 });
    await page.getByRole('link', { name: 'Achados', exact: true }).click();
    await page.getByRole('tab', { name: /Tradução/ }).click();
    await page.getByRole('tab', { name: /Exercícios da biblioteca/ }).click();
    const translationRow = page.getByRole('row').filter({ hasText: '[en] Fique em pe' });
    await expect(translationRow.getByRole('button', { name: 'Agachamento' })).toBeVisible();
    await translationRow.getByRole('button', { name: 'Agachamento' }).click();
    await expect(page.getByText('Texto de origem: Fique em pe')).toBeVisible();
    await expect(page.getByText('Proposta: [en] Fique em pe')).toBeVisible();
    await page.getByRole('link', { name: 'Dados' }).click();
    await page.getByRole('button', { name: 'Exercícios da biblioteca', exact: true }).click();
    await page.getByRole('button', { name: 'Abrir' }).first().click();
    await expect(page.getByText('Fique em pe')).toBeVisible();
  });

  test('042/AC-009.1 AC-009.2 AC-016.1 AC-017.1 encyclopedia reject, grouping, and approval refusal', async ({ page }) => {
    await openConsole(page);
    await page.getByRole('link', { name: 'Achados', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Banana' }).first()).toBeVisible();
    await expect(page.getByRole('cell', { name: 'Banana' }).first()).toBeVisible();
    await page.goto(`/findings/${fixture.encyclopediaId}`);
    await expect(page.getByText('Este índice veio de enciclopédia comunitária e não pode ser aprovado.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Aprovar este achado' })).toHaveCount(0);
    await page.getByRole('link', { name: 'Achados', exact: true }).click();
    await page.getByRole('button', { name: 'Rejeitar índices de enciclopédia' }).click();
    await expect(page.getByRole('dialog').getByText(/Rejeitar índices de enciclopédia comunitária: [1-9]/)).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: 'Rejeitar índices de enciclopédia' }).click();
    await page.goto(`/findings/${fixture.encyclopediaId}`);
    await expect(page.getByText('Estado: rejeitado')).toBeVisible();
    await page.getByRole('link', { name: 'Evidências' }).click();
    await expect(page.getByRole('cell', { name: 'GI 38' })).toHaveCount(0);
  });

  test('042/AC-002.1 AC-002.2 purge encyclopedia sources and refuse dirty data search', async ({ page }) => {
    await openConsole(page);
    appendFileSync(
      join(fixture.root, 'sources.jsonl'),
      `${JSON.stringify({ host: 'encyclopedia.test', url: 'https://encyclopedia.test/gi' })}\n`,
    );
    await page.getByRole('link', { name: 'Painel' }).click();
    await expect(page.getByRole('button', { name: 'Buscar dados nas fontes adicionadas' }).first()).toBeDisabled();
    await page.getByRole('link', { name: 'Fontes' }).click();
    await expect(page.getByText(/URLs que serão removidas: [1-9]/)).toBeVisible({ timeout: 10_000 });
    await page.getByRole('button', { name: 'Remover fontes de enciclopédia' }).click();
    await expect(page.getByRole('dialog').getByText(/Remover fontes de enciclopédia comunitária: [1-9]/)).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: 'Remover fontes de enciclopédia' }).click();
    await expect(page.getByText('URLs que serão removidas: 0')).toBeVisible({ timeout: 10_000 });
    const searchSources = page.locator('section').filter({
      has: page.getByRole('heading', { name: 'Fontes de busca', exact: true }),
    });
    await expect(searchSources.getByRole('cell', { name: 'https://encyclopedia.test/gi' })).toHaveCount(0);
  });

  test('044/AC-010.1 AC-010.2 AC-011.1 stored rows, confrontation, and unchanged catalog', async ({ page }) => {
    await openConsole(page);
    await page.getByRole('link', { name: 'Linhas', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Linhas', exact: true, level: 1 })).toBeVisible();
    await expect(page.getByRole('tab', { name: /Tabela de resposta glicémica/ })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByText(/Mostrando 1–50 de /).first()).toBeVisible();
    await expect(page.getByRole('cell', { name: 'Banana, prata', exact: true })).toBeVisible();
    await expect(page.getByRole('cell', { name: 'Banana medida' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Próxima página' }).first().click();
    await expect(page.getByText(/Mostrando 51–/)).toBeVisible();
    await page.getByRole('tab', { name: /Tabela de contagem de carboidrato/ }).click();
    await expect(page.getByRole('cell', { name: 'Banana medida', exact: true })).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Índice glicêmico' })).toHaveCount(0);
    await page.getByRole('tab', { name: /Confronto/ }).click();
    await expect(page.getByRole('cell', { name: 'lacuna' }).first()).toBeVisible();
    await expect(page.getByRole('cell', { name: 'Banana', exact: true }).first()).toBeVisible();
    await page.goto(`/findings/${fixture.findingId}`);
    await expect(page.getByText('Valor atual da exportação:')).toBeVisible();
    await expect(page.getByText('Confronto: lacuna')).toBeVisible();
    await expect(page.getByText('Faixa: baixo')).toBeVisible();
    await expect(page.getByText('Sinal: candidato a aceite trecho e identidade')).toBeVisible();
    const foods = readFileSync(join(fixture.exportDir, 'foods.jsonl'), 'utf8');
    expect(foods).toContain('"id":"food-banana"');
    expect(foods).toContain('"glycemic_index":null');
  });

  test('042/AC-018.2 worker process group is gone after the suite cleanup path', async ({ page }) => {
    await openConsole(page);
    await page.getByRole('link', { name: 'Trabalhos' }).click();
    await expect(page.getByText('Nenhum processo órfão.')).toBeVisible();
  });

  test('042/AC-019.1 two robots gaps keep distinct list keys', async ({ page }) => {
    await openConsole(page);
    const runs = new Set<string>();
    const collect = async (offset: number): Promise<void> => {
      const response = await page.request.get(`/api/gaps?offset=${offset}&limit=50`);
      expect(response.ok()).toBeTruthy();
      const payload = await response.json() as {
        rows: Array<{ food_id: string; reason: string; run: string }>;
        total: number;
      };
      payload.rows.forEach((row) => {
        if ((row.food_id === 'food-banana' || row.food_id === 'Banana') && row.reason === 'robots') {
          runs.add(row.run);
        }
      });
      if (offset + 50 < payload.total) {
        await collect(offset + 50);
      }
    };
    await collect(0);
    expect(runs.size).toBe(2);
    await page.getByRole('link', { name: 'Execuções' }).click();
    await expect(page.getByText('Lacunas desta busca')).toBeVisible();
  });

  test('045/AC-001.1 AC-001.2 AC-007.1 panel opens without a login form', async ({ page }) => {
    await openConsole(page);
    await expect(page.getByRole('heading', { name: 'Painel', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Entrar', exact: true })).toHaveCount(0);
    await expect(page.getByLabel('Segredo local')).toHaveCount(0);
    await expect(page.getByLabel('E-mail')).toHaveCount(0);
    await expect(page.getByLabel('Senha')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Abrir console' })).toHaveCount(0);
    await expect(page.getByText('Entre com o segredo local')).toHaveCount(0);
  });

  test('045/AC-005.1 reload does not flash a sign-in form', async ({ page }) => {
    await openConsole(page);
    await page.route('**/api/snapshot', async (route) => {
      await new Promise((resolve) => {
        setTimeout(resolve, 400);
      });
      await route.continue();
    });
    await page.reload();
    await expect(page.getByText('Restaurando a sessão.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Entrar', exact: true })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Painel', exact: true })).toBeVisible();
  });

  test('046/AC-001.1 AC-002.1 AC-002.2 AC-002.3 AC-004.1 AC-005.2 findings tabs split jobs and origins', async ({ page }) => {
    await openConsole(page);
    await page.getByRole('link', { name: 'Achados', exact: true }).click();
    await expect(page).toHaveURL(/\/findings\/alimentos\//);
    await expect(page.getByRole('tab', { name: /Alimentos/ })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByText('fly fly fly')).toHaveCount(0);
    await expect(page.getByRole('cell', { name: 'Cenoura', exact: true })).toHaveCount(0);
    await expect(page.getByRole('columnheader', { name: 'Campo' })).toBeVisible();
    await expect(page.getByRole('cell', { name: 'Nome científico' }).first()).toBeVisible();
    await expect(page.getByRole('cell', { name: 'Índice glicêmico' }).first()).toBeVisible();
    const outOfRange = page.getByRole('row').filter({ hasText: '138' });
    await expect(outOfRange.getByRole('button', { name: 'Aprovar este achado' })).toHaveCount(0);
    await page.getByRole('tab', { name: /carrot\.test/ }).click();
    await expect(page.getByRole('cell', { name: 'Cenoura', exact: true })).toBeVisible();
    await expect(page.getByRole('cell', { name: 'Nome científico' })).toHaveCount(0);
    await page.getByRole('tab', { name: /Tradução/ }).click();
    await expect(page).toHaveURL(/\/findings\/traducao\//);
    await page.getByRole('tablist', { name: 'Famílias de catálogo' }).getByRole('tab', { name: /exercise/ }).click();
    await expect(page.getByText('fly fly fly')).toBeVisible();
    await expect(page.getByText(fixture.sourceUrl)).toHaveCount(0);
  });

  test('046/AC-006.1 AC-006.2 bulk approve and empty reject reason', async ({ page }) => {
    await openConsole(page);
    await page.getByRole('link', { name: 'Achados', exact: true }).click();
    await page.getByLabel('Seleccionar Banana, Índice glicêmico').first().check();
    const second = page.getByLabel(/Seleccionar Banana, /).nth(1);
    await second.check();
    await page.getByRole('button', { name: 'Aprovar seleccionados' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Aprovar seleccionados' }).click();
    await expect(page.getByRole('button', { name: 'Aprovar seleccionados' })).toHaveCount(0);
    await page.getByLabel(/Seleccionar Banana, /).first().check();
    await page.getByRole('button', { name: 'Rejeitar seleccionados' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Rejeitar seleccionados' }).click();
    await expect(page.getByText('Motivo da rejeição exigido.')).toBeVisible();
  });

  test('046/AC-007.1 AC-009.1 AC-009.2 AC-011.1 rows tabs and sibling actions', async ({ page }) => {
    await openConsole(page);
    await expect(page.getByRole('button', { name: /Abrir achados de alimentos/ })).toBeVisible();
    const pendingPanel = page.locator('section').filter({
      has: page.getByRole('heading', { name: 'Achados pendentes', exact: true }),
    });
    await expect(pendingPanel.getByRole('table')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Abrir linhas da tabela de resposta glicémica/ })).toBeVisible();
    await page.getByRole('link', { name: 'Linhas', exact: true }).click();
    await expect(page).toHaveURL(/\/linhas\/gi\//);
    await expect(page.getByRole('tab', { name: /Tabela de resposta glicémica/ })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('cell', { name: 'Cenoura', exact: true })).toHaveCount(0);
    await expect(page.getByRole('cell', { name: 'Banana medida' })).toHaveCount(0);
    await page.getByLabel('Buscar linha').fill('Irmãos GI');
    const sibling = page.getByRole('row').filter({ hasText: 'Irmãos GI' });
    await sibling.getByRole('button', { name: 'Aprovar achados desta linha' }).click();
    await expect(page.getByRole('dialog')).toContainText('2');
    await page.getByRole('dialog').getByRole('button', { name: 'Aprovar seleccionados' }).click();
    await expect(sibling.getByText('Sem achados pendentes')).toBeVisible({ timeout: 10_000 });
    await sibling.getByRole('checkbox').check();
    await page.getByRole('tab', { name: /Tabela de contagem de carboidrato/ }).click();
    await expect(page.getByRole('button', { name: 'Aprovar seleccionados' })).toHaveCount(0);
    await page.getByRole('tab', { name: /Tabela de resposta glicémica/ }).click();
    await page.getByRole('tab', { name: /carrot\.test/ }).click();
    await expect(page.getByRole('cell', { name: 'Cenoura', exact: true })).toBeVisible();
    await expect(page.getByRole('cell', { name: 'Banana, prata', exact: true })).toHaveCount(0);
  });

  test('046/AC-012.1 AC-013.1 previous stays in job and reload restores tab', async ({ page }) => {
    await openConsole(page);
    await page.goto(`/findings/${fixture.findingId}`);
    const previous = page.getByRole('button', { name: 'Achado pendente anterior' });
    const next = page.getByRole('button', { name: 'Achado pendente seguinte' });
    if (await next.isEnabled()) {
      await next.click();
      await expect(page.getByText('fly fly fly')).toHaveCount(0);
    }
    if (await previous.isEnabled()) {
      await previous.click();
      await expect(page.getByText('fly fly fly')).toHaveCount(0);
    }
    await page.getByRole('link', { name: 'Achados', exact: true }).click();
    const url = page.url();
    await page.reload();
    await expect(page).toHaveURL(url);
    await expect(page.getByRole('heading', { name: 'Entrar', exact: true })).toHaveCount(0);
    await expect(page.getByRole('tab', { name: /Alimentos/ })).toHaveAttribute('aria-selected', 'true');
  });
});
