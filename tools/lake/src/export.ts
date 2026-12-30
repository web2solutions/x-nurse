import { SQL } from 'bun';
import { createCipheriv, createHash, randomBytes } from 'node:crypto';
import {
  mkdir, mkdtemp, readdir, readFile, writeFile,
} from 'node:fs/promises';
import { join } from 'node:path';
// The local CLI has no package entry point and shares the adapter's production custody contract.
// Type-only: the hosted --verify path must load without the adapters package tree present.
// eslint-disable-next-line import/no-relative-packages, import/extensions
import type { CustomerLease } from '../../../packages/adapters/src/local-customer-custody.ts';

const sources = [
  'catalog_import_runs', 'catalog_recipe_diets', 'catalog_recipe_items', 'catalog_recipes',
  'diet_menus', 'diet_pages', 'food_aliases', 'food_confirmations', 'food_ingredient_scientific_names',
  'food_nutrients', 'food_source_ids', 'foods', 'glossary_terms', 'guide_articles', 'guide_categories',
  'guide_recommendations', 'guide_recommendation_publications', 'guide_recommendation_sets',
  'library_exercises', 'product_categories', 'product_citations', 'product_field_values',
  'product_formula_components', 'product_import_profiles', 'product_launch', 'product_texts',
  'products', 'program_days', 'program_exercises', 'programs', 'published_measures',
  'published_nutrients', 'stack_members', 'stack_phases', 'stacks',
  'nutrient_estimates', 'food_index_sources', 'body_places', 'body_place_points',
  'product_classes', 'collaterals', 'collateral_evidence', 'collateral_paths',
  'collateral_effects', 'product_facts', 'harm_control_contexts', 'publications',
  'news_items', 'blend_components', 'product_half_life_drafts', 'comparison_pairs',
];

const catalogProduct = 'visibility = \'public\' AND creator_group_id IS NULL';
const slugOwned = ['collateral_evidence', 'product_facts', 'harm_control_contexts'];

const productOwned = [
  'product_citations', 'product_field_values', 'product_formula_components',
  'product_import_profiles', 'product_texts',
];

type Row = { body: string };

export default class LocalCatalog {
  static check(input: string): URL {
    const url = new URL(input);
    if (!['postgres:', 'postgresql:'].includes(url.protocol)
      || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
      || !/^\/[a-zA-Z0-9_]+$/u.test(url.pathname) || url.search || url.hash) {
      throw new Error('Local PostgreSQL required');
    }
    return url;
  }

  private static async seedFiles() {
    const script = await readFile('.circleci/hosted-catalog-seed.sh', 'utf8');
    const names = script.match(/seed_inputs=\(\n([^)]+)\)/u)?.[1]?.trim().split(/\s+/u);
    if (!names?.length) throw new Error('Missing 019 inputs');
    const files = names.filter((name) => name.endsWith('.json'));
    const migrations = 'packages/adapters/migrations';
    const derivations = names.filter((name) => !name.endsWith('.json'));
    const cards = 'tools/seed/src/peptide-cards.ts';
    if (derivations.join(',') !== [cards, migrations].join(',')) {
      throw new Error('Unexpected catalog derivation');
    }
    const scripts = (await readdir(migrations)).filter((name) => name.endsWith('.cjs')).sort();
    const paths = [cards, ...scripts.map((file) => join(migrations, file))];
    const hashes = await Promise.all(paths.map(async (name) => ({
      name, sha256: createHash('sha256').update(await readFile(name)).digest('hex'),
    })));
    const inputs = await Promise.all(files.map(async (name) => {
      if (!/^(seed|tools\/seed\/data|packages\/adapters\/data)\/[\w-]+\.json$/u.test(name)) {
        throw new Error('Unexpected input');
      }
      const raw = await readFile(name, 'utf8');
      JSON.parse(raw);
      return { name, raw };
    }));
    inputs.push({ name: 'seed/lake-derivations.json', raw: JSON.stringify(hashes) });
    return inputs;
  }

  /** The seed inputs that no promoted release covers yet, and those it has and the seed lost. */
  static async unpromoted(files?: Record<string, string>): Promise<string[]> {
    const promotion = files ?? (JSON.parse(
      await readFile('tools/lake/promotion.json', 'utf8'),
    ) as { Files: Record<string, string> }).Files;
    const inputs = await LocalCatalog.seedFiles();
    const known = new Set(inputs.map(({ name }) => name));
    return [
      ...inputs.filter(({ name, raw }) => (
        promotion[name] !== createHash('sha256').update(raw).digest('hex')
      )).map(({ name }) => name),
      ...Object.keys(promotion).filter((name) => !known.has(name)),
    ];
  }

  /**
   * Development takes data that was not validated, and an operator validates it in the backoffice
   * (034/FR-024). The hosted database still takes only the promoted release.
   */
  static async verifyPromotion(strict: boolean, files?: Record<string, string>): Promise<void> {
    const names = await LocalCatalog.unpromoted(files);
    if (names.length === 0) {
      return;
    }
    if (strict) {
      throw new Error('Seed differs from the promoted catalog. Restore the approved artifact.');
    }
    process.stderr.write(`Not in a promoted release yet: ${names.join(', ')}\n`);
  }

  private static sourceQuery(table: string) {
    if (slugOwned.includes(table)) {
      return `SELECT to_jsonb(t)::text AS body FROM public."${table}" t
        WHERE product_slug IN (SELECT slug FROM public.products WHERE ${catalogProduct})
        ORDER BY body`;
    }
    if (table === 'products') {
      return `SELECT (to_jsonb(t) - 'reviewed_by' - 'updated_by')::text AS body
        FROM public.products AS t WHERE ${catalogProduct} ORDER BY body`;
    }
    if (productOwned.includes(table)) {
      return `SELECT to_jsonb(t)::text AS body FROM public."${table}" t
        WHERE product_id IN (SELECT id FROM public.products WHERE ${catalogProduct})
        ORDER BY body`;
    }
    if (table === 'publications') {
      return `SELECT (to_jsonb(t) - 'published_by')::text AS body
        FROM public.publications AS t
        WHERE kind <> 'product'
          OR entry_id IN (SELECT id FROM public.products WHERE ${catalogProduct})
        ORDER BY body`;
    }
    if (table === 'guide_recommendations') {
      return `SELECT (to_jsonb(t) - 'reviewed_by' - 'updated_by' - 'confirmed_by')::text AS body
        FROM public.guide_recommendations AS t
        WHERE product_id IS NULL
          OR product_id IN (SELECT id FROM public.products WHERE ${catalogProduct})
        ORDER BY body`;
    }
    if (table === 'guide_recommendation_sets' || table === 'guide_recommendation_publications') {
      return `SELECT (to_jsonb(t) - 'reviewed_by' - 'updated_by' - 'confirmed_by')::text AS body
        FROM public."${table}" AS t
        WHERE owner_kind <> 'product'
          OR owner_id IN (SELECT id FROM public.products WHERE ${catalogProduct})
        ORDER BY body`;
    }
    if (table === 'blend_components') {
      return `SELECT to_jsonb(t)::text AS body FROM public.blend_components t
        WHERE blend_id IN (SELECT id FROM public.products WHERE ${catalogProduct})
        ORDER BY body`;
    }
    if (table === 'product_half_life_drafts') {
      return `SELECT to_jsonb(t)::text AS body FROM public.product_half_life_drafts t
        WHERE product_id IN (SELECT id FROM public.products WHERE ${catalogProduct})
        ORDER BY body`;
    }
    if (table === 'comparison_pairs') {
      return `SELECT (to_jsonb(t) - 'created_by')::text AS body FROM public.comparison_pairs t
        WHERE first_product IN (SELECT id FROM public.products WHERE ${catalogProduct})
          AND second_product IN (SELECT id FROM public.products WHERE ${catalogProduct})
        ORDER BY body`;
    }
    return `SELECT (to_jsonb(t) - 'reviewed_by' - 'updated_by' - 'confirmed_by')::text AS body
      FROM public."${table}" AS t ORDER BY body`;
  }

  private static seal(key: Buffer, value: unknown): Buffer {
    const nonce = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, nonce);
    return Buffer.concat([nonce, cipher.update(JSON.stringify(value)),
      cipher.final(), cipher.getAuthTag()]);
  }

  static async snapshot(
    parent: string,
    key: Buffer,
    query: (statement: string) => Promise<object[]>,
    customerKey?: Buffer,
  ): Promise<string> {
    const files = await LocalCatalog.seedFiles();
    await mkdir(parent, { mode: 0o700, recursive: true });
    const dir = await mkdtemp(join(parent, 'export-'));
    const counts: Record<string, number> = {};
    const jsonl: Record<string, string> = {};
    const seeds = Object.fromEntries(files.map(({ name, raw }) => [
      name, createHash('sha256').update(raw).digest('hex'),
    ]));
    const dump = async (index: number): Promise<void> => {
      const table = sources[index];
      if (!table) return;
      const rows = await query(LocalCatalog.sourceQuery(table)) as Row[];
      counts[table] = rows.length;
      const raw = rows.map((r) => r.body).join('\n');
      jsonl[table] = createHash('sha256').update(raw).digest('hex');
      await writeFile(join(dir, `${table}.jsonl`), raw);
      await dump(index + 1);
    };
    await dump(0);
    const demos = await query(`SELECT m.id, m.group_id, m.name, m.role, m.active
      FROM members m JOIN accounts a ON a.id=m.account_id
      WHERE a.email ~ '^cliente(-([2-9]|1[0-2]))?@x-nurse[.]test$' ORDER BY m.id`);
    await writeFile(join(dir, 'demo.sealed'), LocalCatalog.seal(key, demos), { mode: 0o600 });
    const customers = await query(`SELECT member_id, sealed FROM lake_member_projection
      ORDER BY member_id`) as { member_id: string; sealed: string }[];
    if (customers.length && (!customerKey || customerKey.length !== 32)) {
      throw new Error('Missing sealed customer key');
    }
    if (customerKey && customerKey.length === 32) {
      await writeFile(
        join(dir, 'customer.sealed'),
        LocalCatalog.seal(customerKey, customers),
        { mode: 0o600 },
      );
    }
    await writeFile(join(dir, 'seeds.json'), JSON.stringify(files));
    await writeFile(join(dir, 'complete.json'), JSON.stringify({
      version: 1,
      tables: sources,
      counts,
      jsonl,
      seeds,
      demos: demos.length,
      customers: customers.length,
    }));
    return dir;
  }

  static async run(
    input: string,
    parent: string,
    key: Buffer,
    customerKey?: Buffer,
  ): Promise<void> {
    const url = LocalCatalog.check(input);
    if (key.length !== 32 || !parent) throw new Error('Missing sealed demo key or target');
    if (customerKey && customerKey.length !== 32) throw new Error('Missing sealed customer key');
    const execute = async (lease?: CustomerLease): Promise<void> => {
      const db = new SQL(url.href, { max: 1 });
      let dir = '';
      try {
        await db.begin(async (tx) => {
          await tx`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY`;
          if (lease) {
            const bound = await tx`SELECT identity::text AS identity
              FROM lake_customer_custody WHERE singleton = true`;
            if (bound[0]?.identity !== lease.authority.identity) {
              throw new Error('Lake customer database binding is missing or different');
            }
          }
          const query = (statement: string) => tx.unsafe<object[]>(statement);
          dir = await LocalCatalog.snapshot(parent, key, query, customerKey);
          if (lease && customerKey) {
            await lease.writeEnvelope(dir, await readFile(join(dir, 'customer.sealed')));
          }
        });
        process.stdout.write(`${dir}\n`);
      } finally {
        await db.close();
      }
    };
    if (!customerKey) {
      await execute();
      return;
    }
    const root = process.env.LAKE_CUSTOMER_ROOT ?? '';
    if (!root || parent !== join(root, 'exports')) {
      throw new Error('Private export requires LAKE_CUSTOMER_ROOT and its exports directory');
    }
    // Lazy: the hosted --verify path above must load without the adapters package tree.
    // eslint-disable-next-line import/no-relative-packages, import/extensions
    const { default: LocalCustomerCustody } = await import('../../../packages/adapters/src/local-customer-custody.ts');
    const custody = new LocalCustomerCustody(root);
    await custody.withLease((lease) => execute(lease));
  }
}

if (import.meta.main && process.argv[2] === '--verify') {
  await LocalCatalog.verifyPromotion(process.argv.includes('--strict'));
} else if (import.meta.main) {
  const key = Buffer.from(process.env.LAKE_DEMO_KEY ?? '', 'hex');
  const customer = process.env.LAKE_CUSTOMER_KEY
    ? Buffer.from(process.env.LAKE_CUSTOMER_KEY, 'hex') : undefined;
  await LocalCatalog.run(process.env.DATABASE_URL ?? '', process.argv[2] ?? '', key, customer);
}
