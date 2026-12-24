import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { CatalogProfile, ImportFoodsFromFile, type CatalogSnapshotDraft } from '@x-nurse/application';
import {
  PostgresCatalogSnapshotStore,
  PostgresFoodImportStore,
  migrateUp,
  migrationsDirectory,
} from '@x-nurse/adapters';
import { dryRunDatabase } from '@x-nurse/adapters/testing';
import { describe, expect, it } from 'bun:test';
import ModulesDemo from './modules-demo.ts';
import { demoFoodNames } from './nutrition-demo.ts';
import PeptideCards from './peptide-cards.ts';
import UsageDemo from './usage-demo.ts';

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
  const dir = mkdtempSync(path.join(tmpdir(), 'xn-modules-demo-'));
  const file = path.join(dir, 'foods.json');
  writeFileSync(file, JSON.stringify(foods));
  await new ImportFoodsFromFile(
    { read: (target) => readFile(target, 'utf8') },
    new PostgresFoodImportStore(database),
  ).run(file);
  rmSync(dir, { recursive: true, force: true });
  return { database, close: () => database.close() };
}

describe('modules demo (012/T-017)', () => {
  it('skips in production, without the migration owner, and without the demo account', async () => {
    const database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    try {
      const demo = new ModulesDemo();
      await expect(demo.apply(database, null, { APP_ENV: 'production' })).resolves.toMatchObject({
        skipped: 'production', protocols: 0,
      });
      await expect(demo.apply(database, null, {})).resolves.toMatchObject({ skipped: 'owner' });
      await expect(demo.apply(database, database, {})).resolves.toMatchObject({ skipped: 'account' });
    } finally {
      await database.close();
    }
  });

  it('024/T-007 builds schedules once when the demo owner has stock but no protocols', async () => {
    const { database, close } = await ready();
    try {
      const replacements = {
        accountId: randomUUID(),
        groupId: randomUUID(),
        memberId: randomUUID(),
      };
      await database.query('INSERT INTO groups (id, group_id) VALUES (:groupId, :groupId)', {
        replacements,
      });
      await database.query(
        `INSERT INTO accounts (id, group_id, email, time_zone, email_confirmed_at)
         VALUES (:accountId, :groupId, 'cliente@x-nurse.test', 'UTC', NOW())`,
        { replacements },
      );
      await database.query(
        `INSERT INTO members (id, group_id, name, role, account_id)
         VALUES (:memberId, :groupId, 'Titular', 'owner', :accountId)`,
        { replacements },
      );
      const demo = new ModulesDemo();
      const env = { HEALTH_FIELD_KEYS: key };
      await expect(demo.apply(database, database, env)).rejects.toThrow('module demo stock is missing');
      await database.query(
        `INSERT INTO inventory_items
           (id, group_id, product_id, product_name, quantity_mode, state, total_mg,
            needs_reconstitution, created_at)
         SELECT gen_random_uuid(), :groupId, id, name, 'mass', 'in_use', 5000, false, NOW()
         FROM products WHERE slug IN ('bpc-157', 'testosterone')`,
        { replacements },
      );
      const first = await demo.apply(database, database, env);
      expect(first.protocols).toBe(2);
      expect(first.doses).toBeGreaterThan(0);
      const second = await demo.apply(database, database, env);
      expect(second.protocols).toBe(0);
      expect(second.doses).toBe(0);
      const [rows] = await database.query(
        'SELECT count(*)::int AS total FROM protocols WHERE group_id = :groupId',
        { replacements },
      );
      expect(rows).toEqual([{ total: 2 }]);
    } finally {
      await close();
    }
  }, { timeout: 120_000 });

  it('fills the five modules on the demo group once, idempotently', async () => {
    const { database, close } = await ready();
    try {
      const env = { HEALTH_FIELD_KEYS: key };
      await new UsageDemo().apply(database, database, env);
      const first = await new ModulesDemo().apply(database, database, env);
      expect(first).toMatchObject({
        protocols: 0, weights: 9, photos: 4, labs: 4, orders: 3, links: 2,
      });
      // The 011 usage demo already confirmed some past doses of its protocols; the module
      // demo's history insert skips those (ON CONFLICT) and reports the rest.
      expect(first.doses).toBeGreaterThan(0);
      expect(first.skipped).toBeUndefined();

      const again = await new ModulesDemo().apply(database, database, env);
      expect(again).toEqual({
        protocols: 0, doses: 0, weights: 0, photos: 0, labs: 0, orders: 0, links: 0,
      });

      const [counts] = await database.query(
        `SELECT (SELECT count(*)::int FROM dose_adjustments) AS adjustments,
                (SELECT count(*)::int FROM member_weights) AS weights,
                (SELECT count(*)::int FROM progress_photos) AS photos,
                (SELECT count(*)::int FROM lab_results) AS labs,
                (SELECT count(*)::int FROM purchase_orders) AS orders,
                (SELECT count(*)::int FROM protocol_links WHERE active) AS links,
                (SELECT count(*)::int FROM calendar_tokens WHERE active) AS calendars,
                (SELECT count(*)::int FROM group_files) AS files`,
      );
      // The 011 usage demo records two weeks of weight for each of its twelve accounts, so
      // member_weights holds those rows plus the eight unique (member, day) rows of the demo
      // member (the ninth upsert lands on the same day as the eighth weekly record).
      expect(counts).toEqual([{
        adjustments: expect.any(Number),
        weights: expect.any(Number),
        photos: 4,
        labs: 4,
        orders: 3,
        links: 1,
        calendars: 1,
        files: 5,
      }]);
    } finally {
      await close();
    }
  }, { timeout: 900_000 });
});
