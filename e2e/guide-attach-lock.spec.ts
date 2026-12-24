import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { expect, test } from '@playwright/test';
import pg from 'pg';
import EngineeringProcess from '../tools/tooling/engineering-process.mjs';

// 006/FR-010: a manual product edit held open on PostgreSQL makes the overlapping guide
// attach wait, then return kept. Two connections; PGlite cannot run this wait.

const execFileAsync = promisify(execFile);
const notice = 'Não é prescrição, não é oferta de dose e não substitui avaliação profissional.';

test('006/FR-010 overlapping attach waits and returns kept after the operator edit commits', async () => {
  test.setTimeout(120_000);
  const owner = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  await owner.connect();
  const categoryId = '00000000-0000-4000-8000-000000000631';
  const productId = '00000000-0000-4000-8000-000000000632';
  try {
    await owner.query(
      `INSERT INTO product_categories (id, slug, name_en, name_pt)
       VALUES ($1, 'st-oral-lock', 'Oral', 'Oral')
       ON CONFLICT (slug) DO NOTHING`,
      [categoryId],
    );
    await owner.query(
      `INSERT INTO products (id, slug, name, type, category_id, lifecycle, content_origin, half_life)
       VALUES ($1, 'winstrol-lock', 'Winstrol', 'steroid', $2, 'published', 'import', 'old')
       ON CONFLICT (id) DO UPDATE SET last_operator_edit_at = NULL, half_life = 'old', name = 'Winstrol'`,
      [productId, categoryId],
    );
    const first = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
    const watcher = new pg.Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
    await Promise.all([first.connect(), watcher.connect()]);
    try {
      await first.query('BEGIN');
      const locked = await first.query(
        'SELECT id FROM products WHERE id = $1 FOR UPDATE',
        [productId],
      );
      expect(locked.rowCount).toBe(1);
      await first.query(
        `UPDATE products
            SET name = 'Winstrol operador', half_life = 'operator-half',
                last_operator_edit_at = now(), updated_at = now()
          WHERE id = $1`,
        [productId],
      );
      const engineering = new EngineeringProcess();
      const attach = execFileAsync(
        engineering.bunExecutable,
        engineering.cliArguments('e2e/guide-attach.mjs'),
        {
          env: {
            ...process.env,
            DATABASE_URL: process.env.DATABASE_URL,
            GUIDE_ATTACH_ID: productId,
            GUIDE_ATTACH: JSON.stringify({
              slug: 'winstrol-lock',
              name: 'Winstrol',
              published: true,
              attach: 'steroid',
              category: {
                slug: 'st-oral-lock', nameEn: 'Oral', namePt: 'Oral', color: null,
              },
              document: {
                scalars: { halfLife: '~9HR oral; ~24HR injectable', primaryRoute: 'Oral' },
                texts: {
                  summary: { pt: `${notice} Ficha.`, en: 'This is not a prescription. Card.' },
                  description: { pt: `${notice} Ficha.`, en: 'This is not a prescription. Card.' },
                },
                reconstitution: null,
                syringe: null,
                protocolTiers: null,
                blendComponents: null,
                gaps: ['protocolTiers'],
              },
              facts: {
                evidenceGrade: null,
                safetyGrade: null,
                regulatoryStatus: null,
                halfLife: '~9HR oral; ~24HR injectable',
                vialSize: null,
                commonDose: null,
                primaryRoute: 'Oral',
                storageTemperature: null,
                needsRefrigeration: false,
                sealedShelfDays: null,
                reconstitutedShelfDays: null,
              },
              referenceUnitPriceUsd: null,
              secondReferenceUnitPriceUsd: null,
            }),
          },
        },
      );
      await expect.poll(async () => {
        const blocked = await watcher.query(
          `SELECT 1 FROM pg_stat_activity
            WHERE datname = current_database()
              AND wait_event_type = 'Lock'
              AND query ILIKE '%FROM products WHERE slug%'
              AND query ILIKE '%FOR UPDATE%'`,
        );
        return (blocked.rowCount ?? 0) > 0;
      }).toBe(true);
      await first.query('COMMIT');
      const result = await attach;
      expect(result.stdout.trim()).toBe('kept');
      const saved = await owner.query(
        'SELECT name, half_life FROM products WHERE id = $1',
        [productId],
      );
      expect(saved.rows[0]).toEqual({ name: 'Winstrol operador', half_life: 'operator-half' });
    } finally {
      await first.query('ROLLBACK').catch(() => undefined);
      await Promise.all([first.end(), watcher.end()]);
    }
  } finally {
    await owner.end();
  }
});
