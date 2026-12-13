import {
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { CatalogProfile, ImportFoodsFromFile, type CatalogSnapshotDraft } from '@x-nurse/application';
import {
  ArgonHasher,
  PostgresAuthStore,
  PostgresCatalogSnapshotStore,
  PostgresFoodImportStore,
  migrateUp,
  migrationsDirectory,
} from '@x-nurse/adapters';
import { dryRunDatabase } from '@x-nurse/adapters/testing';
import { describe, expect, it } from 'bun:test';
import PeptideCards from './peptide-cards.ts';
import UsageDemo, { demoOperators, requireSeedStep } from './usage-demo.ts';

const key = `k1:${Buffer.alloc(32, 4).toString('base64')}`;

const extra: CatalogSnapshotDraft[] = [
  ['anavar', 'Oxandrolone', 'steroid'],
  ['testosterone', 'Testosterone', 'steroid'],
  ['vitamin-c', 'Vitamin C', 'supplement'],
  ['vitamin-e', 'Vitamin E', 'supplement'],
  ['magnesium-taurate', 'Magnesium Taurate', 'supplement'],
].map(([slug, name, type]) => ({
  slug: slug!,
  name: name!,
  type: type as 'steroid' | 'supplement',
  categorySlug: type === 'steroid' ? 'st-oral' : 'su-vitamin',
  categoryNameEn: 'Demo',
  categoryNamePt: 'Demo',
  halfLife: null,
  primaryRoute: 'Oral',
  texts: {
    summary: { pt: `${name} Não é prescrição.`, en: `${name} Not a prescription.` },
    description: { pt: 'Descrição.', en: 'Description.' },
  },
  profile: CatalogProfile.blank(),
}));

const foods = ['Aveia', 'Filé de Frango', 'Arroz Branco', 'Feijão Carioca', 'Banana'].map((namePt) => ({
  sourceId: namePt,
  namePt,
  nameEn: namePt,
  category: 'Outros',
  servingUnit: 'g',
  servingSizeGrams: 100,
  nutrients: {
    calories: 100,
    protein: 10,
    carbohydrate: 10,
    fat: 1,
  },
}));

async function ready(): Promise<{
  close: () => Promise<void>;
  database: Awaited<ReturnType<typeof dryRunDatabase>>;
}> {
  const database = await dryRunDatabase();
  await migrateUp(database, migrationsDirectory);
  await new PostgresCatalogSnapshotStore(database).apply(
    [...PeptideCards.drafts(), ...extra],
    new Date('2026-12-09T12:00:00Z'),
  );
  const dir = mkdtempSync(path.join(tmpdir(), 'xn-demo-'));
  const file = path.join(dir, 'foods.json');
  writeFileSync(file, JSON.stringify(foods));
  await new ImportFoodsFromFile(
    { read: (target) => readFile(target, 'utf8') },
    new PostgresFoodImportStore(database),
  ).run(file);
  rmSync(dir, { recursive: true, force: true });
  return { database, close: () => database.close() };
}

describe('demo accounts (006/FR-023)', () => {
  it('does nothing in production and refuses a breached password before any write', async () => {
    const database = await dryRunDatabase();
    try {
      const demo = new UsageDemo();
      await expect(demo.apply(database, null, { APP_ENV: 'production' })).resolves.toMatchObject({
        skipped: 'production', accounts: 0,
      });
      const blocked = new UsageDemo({ isBreached: () => true });
      await expect(blocked.apply(database, null, {})).rejects.toThrow('breached list');
    } finally {
      await database.close();
    }
  });

  it('skips until the catalog and the meal foods exist, then stocks twelve accounts once', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      const demo = new UsageDemo();
      await expect(demo.apply(database, null, {})).resolves.toMatchObject({ skipped: 'catalog' });
      await new PostgresCatalogSnapshotStore(database).apply(
        [...PeptideCards.drafts(), ...extra],
        new Date('2026-12-09T12:00:00Z'),
      );
      await expect(demo.apply(database, null, {})).rejects.toThrow('HEALTH_FIELD_KEYS');
      await expect(demo.apply(database, null, { HEALTH_FIELD_KEYS: 'k1:short' }))
        .rejects.toThrow('32 bytes');
      await expect(demo.apply(database, null, { HEALTH_FIELD_KEYS: key })).rejects.toThrow('meal foods');

      const { database: stocked, close } = await ready();
      try {
        const env = { HEALTH_FIELD_KEYS: key };
        const first = await new UsageDemo().apply(stocked, null, env);
        expect(first).toMatchObject({
          skipped: null, accounts: 12, operator: false, items: 96, routines: 12, meals: 60,
        });
        const withOperator = await new UsageDemo().apply(stocked, stocked, env);
        expect(withOperator).toMatchObject({
          accounts: 0, operator: true, items: 0, routines: 0, meals: 0,
        });
        const again = await new UsageDemo().apply(stocked, stocked, env);
        const [support] = await stocked.query(
          `SELECT (SELECT count(*)::int FROM profiles WHERE sealed IS NOT NULL) AS sealed,
                  (SELECT count(*)::int FROM deletion_requests) AS deletions,
                  (SELECT count(*)::int FROM feedback) AS feedback,
                  (SELECT count(*)::int FROM feedback_notes) AS notes,
                  (SELECT count(*)::int FROM guide_categories) AS guides,
                  (SELECT count(*)::int FROM glossary_terms WHERE origin = 'import'
                     AND definition_pt IS NULL) AS drafts,
                  (SELECT count(*)::int FROM guide_articles) AS articles,
                  (SELECT count(*)::int FROM news_items) AS news,
                  (SELECT count(*)::int FROM legal_documents) AS legal,
                  (SELECT count(*)::int FROM accounts a WHERE NOT EXISTS (
                     SELECT 1 FROM legal_acceptances l WHERE l.account_id = a.id)) AS unaccepted,
                  (SELECT count(*)::int FROM affiliates) AS affiliates,
                  (SELECT count(*)::int FROM affiliate_clicks) AS clicks,
                  (SELECT count(*)::int FROM affiliate_commissions) AS commissions,
                  (SELECT count(*)::int FROM affiliate_payouts) AS payouts,
                  (SELECT count(*)::int FROM scheduled_runs WHERE status = 'failed') AS failedRuns,
                  (SELECT count(*)::int FROM exchange_rates) AS rates`,
        );
        expect(support).toEqual([{
          sealed: 12,
          deletions: 1,
          feedback: 4,
          notes: 1,
          guides: 2,
          articles: 1,
          news: 1,
          drafts: expect.any(Number),
          legal: 2,
          unaccepted: 0,
          affiliates: 2,
          clicks: 25,
          commissions: 3,
          payouts: 2,
          failedruns: 1,
          rates: 25,
        }]);
        expect(again.accounts).toBe(0);
        expect(again.items).toBe(0);

        const account = await new PostgresAuthStore(stocked)
          .findAccountByEmail(UsageDemo.customerEmail);
        expect(account?.emailConfirmedAt).toBeTruthy();
        expect(await new ArgonHasher().verify(account?.passwordHash ?? '', UsageDemo.password)).toBe(true);
        const [counts] = await stocked.query(
          `SELECT
             (SELECT count(*)::int FROM accounts) AS accounts,
             (SELECT count(*)::int FROM inventory_items WHERE state = 'in_use') AS items,
             (SELECT count(*)::int FROM protocols WHERE state = 'active') AS protocols,
             (SELECT count(*)::int FROM protocols
                WHERE state = 'active' AND dose_mg = 1 AND first_time = '08:00'
                  AND second_time IS NULL) AS scheduled,
             (SELECT count(*)::int FROM routines) AS routines,
             (SELECT count(*)::int FROM diary_entries) AS meals,
             (SELECT count(*)::int FROM nutrition_settings) AS settings,
             (SELECT count(*)::int FROM operators) AS operators`,
        );
        expect(counts).toEqual([{
          accounts: 12,
          items: 96,
          protocols: 96,
          scheduled: 60,
          routines: 12,
          meals: 60,
          settings: 12,
          operators: 5,
        }]);
        const [operators] = await stocked.query("SELECT email, array_to_string(roles, ',') AS roles FROM operators ORDER BY email");
        expect(operators).toEqual(demoOperators
          .map((operator) => ({ email: operator.email, roles: operator.roles.join(',') }))
          .sort((a, b) => a.email.localeCompare(b.email)));
      } finally {
        await close();
      }
    } finally {
      await database.close();
    }
  }, { timeout: 300_000 });

  it('stops when a demo step is refused', () => {
    expect(() => requireSeedStep(false, 'seed: refused')).toThrow('refused');
    requireSeedStep(true, 'seed: ok');
  });

  it('the dev sign-in forms show the same demo account', () => {
    const root = new URL('../../..', import.meta.url);
    const web = readFileSync(new URL('apps/web/src/dev-login.ts', root), 'utf8');
    const office = readFileSync(new URL('apps/backoffice-web/src/dev-login.ts', root), 'utf8');
    expect(web).toContain(UsageDemo.customerEmail);
    expect(web).toContain(UsageDemo.password);
    expect(office).toContain(UsageDemo.operatorEmail);
    expect(office).toContain(UsageDemo.password);
  });
});
