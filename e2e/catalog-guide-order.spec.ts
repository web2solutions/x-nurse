import { spawnSync } from 'node:child_process';
import {
  mkdtempSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import pg from 'pg';
import EngineeringProcess from '../tools/tooling/engineering-process.mjs';
import { origins, ptSite } from './origins';

const root = fileURLToPath(new URL('..', import.meta.url));
const shared = ['hcg', 'hmg', 'lipo-c'];
type Source = { slug: string; name: string; externalId?: string };
type Guide = Source & { scalars: { routePt: string } };
type Product = { id: string; slug: string; name: string; type: string };

function run(script: string, files: string[]): void {
  const result = spawnSync(process.execPath, new EngineeringProcess().cliArguments(script, files), {
    cwd: root, env: process.env, encoding: 'utf8',
  });
  expect(result.status, result.stdout + result.stderr).toBe(0);
}

// 006/FR-004, FR-005, FR-022, FR-024, T-037. Use the committed records with
// private slugs so a parallel run never modifies the real seeded catalog.
test('XNU-303 shared guides keep the snapshot type and product identity in either order', async ({ page, request }) => {
  test.setTimeout(120_000);
  const database = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await database.connect();
  const dir = mkdtempSync(join(tmpdir(), 'catalog-order-'));
  const prefix = `order-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const slugs: string[] = [];
  const read = (file: string): string => readFileSync(join(root, file), 'utf8');
  const write = (file: string, data: unknown): string => {
    const path = join(dir, file);
    writeFileSync(path, JSON.stringify(data));
    return path;
  };
  try {
    const { guides } = JSON.parse(read('seed/peptide-guide.json')) as { guides: Guide[] };
    const verifyOrder = async (first: 'catalog' | 'guide') => {
      const isolate = <T extends Source>(row: T): T => ({
        ...row,
        slug: `${prefix}-${first}-${row.slug}`,
        ...(row.externalId ? { externalId: `${prefix}-${first}-${row.externalId}` } : {}),
      });
      const subset = (path: string) => (JSON.parse(read(path)) as Source[])
        .filter((row) => shared.includes(row.slug)).map(isolate);
      const rows = guides.filter((row) => shared.includes(row.slug)).map(isolate);
      expect(rows).toHaveLength(shared.length);
      const keys = rows.map((row) => row.slug);
      slugs.push(...keys);
      const files = [
        write('compounds.json', subset('tools/seed/data/compounds.json')),
        write('foods.json', []),
        write('extras.json', subset('seed/sarms-supplies.json')),
      ];
      const guideFile = write('guide.json', { guides: rows });
      const catalog = () => run('tools/seed/src/seed-cli.ts', files);
      const guide = () => run('packages/adapters/src/import-guides-cli.ts', [guideFile]);
      const [start, finish] = first === 'catalog' ? [catalog, guide] : [guide, catalog];
      const products = async () => (await database.query<Product>('SELECT id, slug, name, type FROM products WHERE slug = ANY($1) ORDER BY slug', [keys])).rows;
      start();
      const initial = await products();
      expect(initial).toHaveLength(shared.length);
      finish();
      const combined = await products();
      expect(combined.map((row) => row.id)).toEqual(initial.map((row) => row.id));
      await combined.reduce(async (previous, product) => {
        await previous;
        const supplement = product.slug.endsWith('-lipo-c');
        const type = supplement ? 'supplement' : 'peptide';
        expect(product.type).toBe(type);
        const url = `${origins.api}/v1/public/catalog/products`;
        const listing = await request.get(`${url}?type=${type}`);
        expect(listing.ok()).toBe(true);
        const { products: matches } = await listing.json() as { products: Product[] };
        expect(matches.filter((row) => row.slug === product.slug)).toHaveLength(1);
        const response = await request.get(`${url}/${product.slug}`);
        expect(response.ok()).toBe(true);
        const detail = await response.json() as Product & { guide: Guide };
        expect(detail.type).toBe(type);
        const source = rows.find((row) => row.slug === product.slug);
        expect(detail.guide.scalars.routePt).toBe(source?.scalars.routePt);
        const section = supplement ? 'suplementos' : 'peptideos';
        await page.goto(`${ptSite(origins.site, `/${section}/${product.slug}`)}`);
        const title = page.getByRole('heading', { name: detail.name, exact: true }).first();
        await expect(title).toBeVisible();
      }, Promise.resolve());
      await database.query(`UPDATE products SET name = name || ' revisado', content_origin = 'operator',
           last_operator_edit_at = now() WHERE slug = ANY($1)`, [keys]);
      const edited = await products();
      start();
      finish();
      expect(await products()).toEqual(edited);
      const links = await database.query(`SELECT p.id FROM products p JOIN product_import_profiles i ON p.id = i.product_id
          WHERE p.slug = ANY($1) AND p.guide IS NOT NULL ORDER BY p.slug`, [keys]);
      expect(links.rows.map((row) => row.id)).toEqual(initial.map((row) => row.id));
    };
    await verifyOrder('catalog');
    await verifyOrder('guide');
  } finally {
    rmSync(dir, { recursive: true, force: true });
    try {
      await database.query('DELETE FROM products WHERE slug = ANY($1)', [slugs]);
    } finally {
      await database.end();
    }
  }
});
