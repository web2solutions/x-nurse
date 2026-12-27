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
import { demoFoodNames } from './nutrition-demo.ts';
import demoPrograms from './demo-programs.ts';
import UsageDemo, {
  demoOperators, requireSeedStep,
} from './usage-demo.ts';

const key = `k1:${Buffer.alloc(32, 4).toString('base64')}`;

const extra: CatalogSnapshotDraft[] = [
  ['anavar', 'Oxandrolone', 'steroid'],
  ['testosterone', 'Testosterone', 'steroid'],
  ['vitamin-c', 'Vitamin C', 'supplement'],
  ['vitamin-e', 'Vitamin E', 'supplement'],
  ['magnesium-taurate', 'Magnesium Taurate', 'supplement'],
  ['creatine', 'Creatine Monohydrate', 'supplement'],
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

const foods = demoFoodNames.map((namePt) => ({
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
      const short = { APP_ENV: 'production', DEMO_PASSWORD: 'short' };
      await expect(demo.apply(database, null, short)).rejects.toThrow('DEMO_PASSWORD');
      const published = { APP_ENV: 'production', DEMO_PASSWORD: UsageDemo.password };
      await expect(demo.apply(database, null, published)).rejects.toThrow('DEMO_PASSWORD');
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
      await expect(demo.apply(database, null, { HEALTH_FIELD_KEYS: key })).rejects.toThrow('demo foods');

      const { database: stocked, close } = await ready();
      try {
        const env = { HEALTH_FIELD_KEYS: key };
        const first = await new UsageDemo().apply(stocked, null, env);
        expect(first).toMatchObject({
          skipped: null, accounts: 12, operator: false, items: 108, routines: 12, meals: 4891,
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
        const [members] = await stocked.query(
          `SELECT m.role, a.email FROM accounts a JOIN members m ON m.account_id = a.id
            WHERE a.group_id = (SELECT group_id FROM accounts WHERE email = 'cliente-4@x-nurse.test')
            ORDER BY m.role`,
        );
        expect(members).toEqual([
          { role: 'child', email: 'filho@x-nurse.test' },
          { role: 'dependent', email: 'dependente@x-nurse.test' },
          { role: 'owner', email: 'cliente-4@x-nurse.test' },
          { role: 'partner', email: 'parceiro@x-nurse.test' },
        ]);
        const [professionals] = await stocked.query(
          `SELECT kind, status FROM professional_accounts WHERE password_hash IS NOT NULL
            ORDER BY status, kind`,
        );
        expect(professionals).toEqual([
          { kind: 'nutritionist', status: 'approved' },
          { kind: 'nutrologist', status: 'approved' },
          { kind: 'personal-trainer', status: 'approved' },
          { kind: 'physician', status: 'approved' },
          { kind: 'nutritionist', status: 'pending' },
        ]);
        const [counts] = await stocked.query(
          `SELECT
             (SELECT count(*)::int FROM accounts) AS accounts,
             (SELECT count(*)::int FROM inventory_items WHERE state = 'in_use') AS items,
             (SELECT count(*)::int FROM protocols WHERE state = 'active') AS protocols,
             (SELECT count(*)::int FROM protocols
                WHERE state = 'active' AND dose_mg IS NOT NULL
                  AND first_time IS NOT NULL) AS scheduled,
             (SELECT count(*)::int FROM routines) AS routines,
             (SELECT count(*)::int FROM diary_entries) AS meals,
             (SELECT count(*)::int FROM nutrition_settings) AS settings,
             (SELECT count(*)::int FROM operators) AS operators`,
        );
        expect(counts).toEqual([{
          accounts: 15,
          items: 96,
          protocols: 96,
          scheduled: 96,
          // An own routine, an earlier plan, and the active plan per account (016/FR-019, FR-020).
          routines: 36,
          meals: 4891,
          settings: 12,
          operators: 5,
        }]);
        const [plans] = await stocked.query(
          `SELECT count(*)::int AS plans, count(DISTINCT goal)::int AS goals,
             (SELECT count(*)::int FROM training_sessions s JOIN routines p ON p.id = s.routine_id
              WHERE p.goal IS NOT NULL AND s.status = 'completed') AS sessions
           FROM routines r WHERE goal IS NOT NULL AND EXISTS (
             SELECT 1 FROM routine_activations a WHERE a.routine_id = r.id AND a.ended_at IS NULL)`,
        );
        expect(plans).toEqual([{ plans: 12, goals: 7, sessions: expect.any(Number) }]);
        // Every completed session follows a plan and falls on one of its weekdays (016/FR-022).
        const [loose] = await stocked.query(
          `SELECT count(*)::int AS loose FROM training_sessions
           WHERE status = 'completed' AND routine_id IS NULL`,
        );
        expect(loose).toEqual([{ loose: 0 }]);
        expect((plans as { sessions: number }[])[0]!.sessions).toBeGreaterThan(12 * 11);
        const [rich] = await stocked.query(
          `SELECT
             (SELECT count(*)::int FROM training_sessions WHERE status = 'completed') AS sessions,
             (SELECT count(*)::int FROM training_sets) AS sets,
             (SELECT count(*)::int FROM measurements) AS measurements,
             (SELECT count(*)::int FROM weight_records) AS weights,
             (SELECT count(DISTINCT local_day)::int FROM diary_entries) AS diarydays,
             (SELECT count(*)::int FROM diary_entries
                WHERE meal_slot IS NULL OR eaten_at IS NULL OR food_name IS NULL) AS unplaced,
             (SELECT count(*)::int FROM own_foods) AS ownfoods,
             (SELECT count(*)::int FROM saved_meals) AS savedmeals,
             (SELECT count(*)::int FROM saved_meals WHERE yield_portions IS NOT NULL) AS recipes,
             (SELECT count(*)::int FROM avoided_foods) AS avoided,
             (SELECT count(*)::int FROM member_measures) AS ownmeasures,
             (SELECT count(*)::int FROM nutrition_assessments) AS assessments,
             (SELECT count(*)::int FROM day_check_ins) AS checkins,
             (SELECT count(DISTINCT (account_id, local_day))::int FROM plan_items) AS planneddays,
             (SELECT count(DISTINCT account_id)::int FROM recorded_targets) AS targets,
             (SELECT count(DISTINCT account_id)::int FROM water_entries) AS water,
             (SELECT count(*)::int FROM programs WHERE source_key = 'demo-seed') AS programs,
             (SELECT count(*)::int FROM inventory_items WHERE state IN ('empty', 'discarded')) AS archived,
             (SELECT count(*)::int FROM inventory_items i WHERE i.state = 'in_use'
                AND (SELECT COALESCE(sum(u.quantity), 0) FROM usage_logs u
                  WHERE u.item_id = i.id AND u.kind <> 'reconstitution') * 4 > i.total_mg) AS lowstock,
             (SELECT count(*)::int FROM follows WHERE status = 'accepted') AS follows,
             (SELECT count(*)::int FROM session_posts) AS posts,
             (SELECT count(*)::int FROM session_reactions) AS reactions,
             (SELECT count(*)::int FROM session_comments) AS comments,
             (SELECT count(*)::int FROM member_posts) AS writings,
             (SELECT count(*)::int FROM members) AS members,
             (SELECT count(*)::int FROM groups WHERE name <> '') AS namedgroups`,
        );
        expect(rich).toEqual([{
          // Every session follows a trainer plan (016/FR-019, FR-022): eleven trained weeks per
          // account plus this week up to yesterday, so the count depends on today's weekday.
          sessions: expect.any(Number),
          sets: expect.any(Number),
          measurements: 96,
          weights: 1080,
          diarydays: 82,
          unplaced: 0,
          ownfoods: 12,
          savedmeals: 24,
          recipes: 12,
          avoided: 12,
          ownmeasures: 12,
          assessments: 12,
          checkins: 367,
          planneddays: 12 * 19,
          targets: 12,
          water: 12,
          // Four complete team programs (016/FR-023).
          programs: 4,
          archived: 12,
          lowstock: expect.any(Number),
          follows: 12,
          posts: 48,
          reactions: 48,
          comments: 12,
          writings: 24,
          members: 27,
          namedgroups: 12,
        }]);
        const { sessions: total } = (rich as { sessions: number }[])[0]!;
        // At least two and at most five sessions a week, eleven trained weeks, twelve accounts.
        expect(total).toBeGreaterThanOrEqual(12 * 11 * 2);
        expect(total).toBeLessThanOrEqual(12 * 12 * 5);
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
  }, { timeout: 900_000 });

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

describe('team programs of the seed (016/FR-023)', () => {
  it('names a short day and an exercise outside the catalog, and passes the shipped programs', async () => {
    const raw = JSON.parse(await readFile(
      new URL('../../../packages/adapters/data/exercises.json', import.meta.url),
      'utf8',
    )) as { exercises: { namePt: string }[] };
    const catalog = new Set(raw.exercises.map((entry) => entry.namePt));
    expect(UsageDemo.programGaps(demoPrograms, catalog)).toEqual([]);
    expect(demoPrograms.map((program) => program.days?.length)).toEqual([2, 4, 3, 3]);
    expect(UsageDemo.programGaps([{
      sourceKey: 'demo-seed',
      externalId: 'curto',
      days: [{
        label: 'Dia A',
        exercises: [{
          name: 'Exercício inventado', sets: 3, repLow: 8, repHigh: 10,
        }],
      }],
    }], catalog)).toEqual([
      'curto Dia A: 1 exercises',
      'curto Dia A: Exercício inventado is not in the catalog',
    ]);
  });
});
