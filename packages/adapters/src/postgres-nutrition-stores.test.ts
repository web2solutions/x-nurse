import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import type { Sequelize } from 'sequelize';
import {
  DiaryEntry,
  Food,
  FoodImporter,
  type SnapshotFoodRow,
} from '@x-nurse/domain';
import { dryRunDatabase } from './dry-run-database';
import { withAccount } from './group-access';
import HealthFieldVault from './health-field-vault';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresDiaryStore from './postgres-diary-store';
import PostgresFoodImportStore from './postgres-food-import-store';
import PostgresFoodStore from './postgres-food-store';
import PostgresMeasurementStore from './postgres-measurement-store';
import PostgresNutritionSettingsStore from './postgres-nutrition-settings-store';
import PostgresProfileStore from './postgres-profile-store';
import PostgresWeightStore from './postgres-weight-store';

const groupA = '11111111-1111-4111-8111-111111111111';
const memberA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const memberB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const id = (suffix: string) => `00000000-0000-4000-8000-${suffix.padStart(12, '0')}`;

function food(overrides: Partial<ConstructorParameters<typeof Food>[0]> = {}): Food {
  return new Food({
    id: id('1'),
    namePt: 'Arroz branco',
    nameEn: 'White rice',
    category: 'Grãos',
    retired: false,
    flags: [],
    servingUnit: 'g',
    servingSizeGrams: 100,
    servingMarkedDefault: true,
    snapshotServingUnit: null,
    snapshotServingSizeGrams: null,
    confirmedFields: [],
    snapshot: {
      calories: 130, protein: 2.7, carbohydrate: 28, fat: 0.3,
    },
    working: {
      calories: 130, protein: 2.7, carbohydrate: 28, fat: 0.3,
    },
    ...overrides,
  });
}

function snapshotRows(): SnapshotFoodRow[] {
  return [{
    sourceId: 'src-1',
    namePt: 'Feijão carioca',
    nameEn: 'Carioca beans',
    category: 'Leguminosas',
    servingUnit: null,
    servingSizeGrams: null,
    nutrients: {
      calories: 128, protein: 8.6, carbohydrate: 22.7, fat: 0.5, vitaminC: 0,
    },
  }, {
    sourceId: 'src-2',
    namePt: 'Feijão carioca',
    nameEn: 'Beans, carioca',
    category: 'Leguminosas',
    servingUnit: null,
    servingSizeGrams: null,
    nutrients: {
      calories: 128, protein: 8.6, carbohydrate: 22.7, fat: 0.5, vitaminC: 0,
    },
  }];
}

describe('nutrition stores on Postgres (008/T-102, FR-001..FR-016)', () => {
  let database: Sequelize;

  beforeEach(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    await database.query(
      'INSERT INTO groups (id, group_id) VALUES (:groupA, :groupA)',
      { replacements: { groupA } },
    );
    await database.query(
      `INSERT INTO accounts (id, group_id, email, time_zone, email_confirmed_at)
       VALUES
         (:memberA, :groupA, 'a@example.com', 'America/Sao_Paulo', now()),
         (:memberB, :groupA, 'b@example.com', 'America/Sao_Paulo', now())`,
      { replacements: { memberA, memberB, groupA } },
    );
    // Each account is a member of its group: the profile inputs live on that member's sealed
    // profile (decision 0012).
    await database.query(
      `INSERT INTO members (id, group_id, name, role, account_id)
       VALUES (:rowA, :groupA, 'A', 'owner', :memberA), (:rowB, :groupA, 'B', 'partner', :memberB)`,
      {
        replacements: {
          rowA: id('a1'), rowB: id('b1'), groupA, memberA, memberB,
        },
      },
    );
  }, 60_000);

  afterEach(async () => {
    await database.close();
  });

  it('saves and reads a food through the operator, member, and public roles', async () => {
    const store = new PostgresFoodStore(database);
    await store.save(food());
    const found = await store.findById(id('1'));
    expect(found?.workingValue('calories')).toBe(130);
    expect(found?.servingMarkedDefault).toBe(true);
    // The member and public readers resolve the same row while it is not retired.
    expect((await store.memberReader().findById(id('1')))?.namePt).toBe('Arroz branco');
    expect((await store.publicReader().findById(id('1')))?.nameEn).toBe('White rice');
    expect(await store.listPublic('arroz')).toEqual([{
      id: id('1'),
      namePt: 'Arroz branco',
      nameEn: 'White rice',
      category: 'Grãos',
      macros: {
        calories: 130, protein: 2.7, carbohydrate: 28, fat: 0.3,
      },
    }]);
    // Two published versions of one value: only the food page shows them, each with its label.
    await store.save(food({
      snapshot: {
        calories: 130, protein: 9, carbohydrate: 28, fat: 0.3,
      },
    }));
    expect((await store.listPublic('arroz'))[0]?.macros).toBeNull();
    await store.save(food());
    // Once launched, the macros wait for the confirmation of all four values (008/FR-014).
    expect((await store.listPublic('arroz', true))[0]?.macros).toBeNull();
    await store.save(['calories', 'protein', 'carbohydrate', 'fat'].reduce(
      (row, field) => row.withConfirmedField(field as 'calories'),
      food(),
    ));
    expect((await store.listPublic('arroz', true))[0]?.macros?.protein).toBe(2.7);
    // Retired: hidden from the member and the public roles, listed in the backoffice.
    await store.save(new Food({ ...food().props(), retired: true }));
    await expect(store.memberReader().findById(id('1'))).resolves.toBeNull();
    await expect(store.publicReader().findById(id('1'))).resolves.toBeNull();
    await expect(store.listPublic()).resolves.toEqual([]);
    await expect(store.listForBackoffice()).resolves.toHaveLength(1);
  });

  it('keeps confirmations across an edit and reads them back', async () => {
    const store = new PostgresFoodStore(database);
    await store.save(food());
    const confirmed = food().withConfirmedField('calories');
    await store.save(confirmed);
    const found = await store.findById(id('1'));
    expect(found?.isConfirmed('calories')).toBe(true);
    expect(found?.isConfirmed('protein')).toBe(false);
    await expect(store.listedFoodIds()).resolves.toEqual([id('1')]);
  });

  it('XNU-172: records the confirmer and keeps the first moment across later saves', async () => {
    await database.query(
      `INSERT INTO operators (id, email, password_hash, roles)
       VALUES (:opId, 'editor@example.com', 'hash', '{catalog editor}')`,
      { replacements: { opId: id('0b1') } },
    );
    const store = new PostgresFoodStore(database);
    await store.save(food());
    await store.save(food().withConfirmedField('calories', id('0b1')));
    const first = await store.findById(id('1'));
    const confirmation = first?.confirmationOf('calories');
    expect(confirmation?.confirmedBy).toBe(id('0b1'));
    expect(confirmation?.confirmedByEmail).toBe('editor@example.com');
    expect(confirmation?.confirmedAt).toBeInstanceOf(Date);
    // A later save that does not touch the confirmation keeps the first row: the author
    // and the moment are the first confirmation, not the last edit (decision 0019 item 14).
    await new Promise((resolve) => { setTimeout(resolve, 20); });
    await store.save(new Food({ ...first!.props(), namePt: 'Arroz branco integral' }));
    const second = await store.findById(id('1'));
    expect(second?.confirmationOf('calories')).toEqual(confirmation);
    // The member role never reads the operator identity.
    const memberView = await store.memberReader().findById(id('1'));
    expect(memberView?.isConfirmed('calories')).toBe(true);
    expect(memberView?.confirmationOf('calories')?.confirmedBy).toBeNull();
  });

  it('stores estimates apart and flips the state on accept', async () => {
    const store = new PostgresFoodStore(database);
    await store.save(food());
    await store.saveEstimate(id('1'), {
      nutrient: 'vitaminC',
      value: 5,
      minimum: 4,
      maximum: 6,
      state: 'pending',
      label: 'estimate',
    });
    const pending = await store.pendingEstimates(id('1'));
    expect(pending).toEqual([{
      nutrient: 'vitaminC', value: 5, minimum: 4, maximum: 6, state: 'pending', label: 'estimate',
    }]);
    // The public page reads the same estimate before launch (008/FR-014).
    await expect(store.publicReader().pendingEstimates(id('1'))).resolves.toEqual(pending);
    await store.saveEstimate(id('1'), { ...pending[0]!, state: 'accepted' });
    await expect(store.pendingEstimates(id('1'))).resolves.toEqual([
      { ...pending[0]!, state: 'accepted' },
    ]);
  });

  it('searches by name and by alias with the member role', async () => {
    const imports = new PostgresFoodImportStore(database);
    const plan = FoodImporter.plan(snapshotRows(), []);
    await imports.apply(plan);
    const store = new PostgresFoodStore(database);
    // The twins collapsed into one food keeping the alias (008/AC-011.1).
    const found = await store.search('carioca');
    expect(found).toHaveLength(1);
    const byAlias = await store.search('Beans, carioca');
    expect(byAlias).toHaveLength(1);
    expect(byAlias[0]!.id).toBe(found[0]!.id);
    expect(byAlias[0]!.workingValue('vitaminC')).toBe(0);
    await expect(store.search('does-not-exist')).resolves.toEqual([]);
  });

  it('refreshes the snapshot without replacing a confirmed working value (008/AC-011.6)', async () => {
    const imports = new PostgresFoodImportStore(database);
    await imports.apply(FoodImporter.plan(snapshotRows(), []));
    const store = new PostgresFoodStore(database);
    const [existing] = await store.search('carioca');
    const confirmed = existing!.withConfirmedField('protein');
    await store.save(confirmed);
    // A later snapshot with a different protein keeps the confirmed working value.
    const refresh = snapshotRows().map((row) => ({
      ...row,
      nutrients: { ...row.nutrients, protein: 9.9 },
    }));
    const plan = FoodImporter.plan(refresh, await imports.existingFoods());
    await imports.apply(plan);
    const [after] = await store.search('carioca');
    expect(after!.workingValue('protein')).toBe(8.6);
    expect(after!.snapshotValue('protein')).toBe(9.9);
  });

  it('reports negative snapshot values as gaps and reads multi-flag rows back (008/AC-011.4)', async () => {
    const imports = new PostgresFoodImportStore(database);
    await imports.apply(FoodImporter.plan(snapshotRows(), []));
    await database.query(
      "UPDATE food_nutrients SET snapshot = -5 WHERE nutrient = 'calories'",
    );
    await database.query(
      "UPDATE foods SET flags = '{\"twin\",\"flagged\"}'",
    );
    const existing = await imports.existingFoods();
    expect(existing.flatMap((state) => state.gaps)).toContain('calories');
    const rawFlags: string[] = existing.flatMap((state) => state.flags);
    expect(rawFlags).toEqual(['twin', 'flagged']);
  });

  it('rolls the whole import back when one row fails (006/FR-021)', async () => {
    const imports = new PostgresFoodImportStore(database);
    const plan = FoodImporter.plan(snapshotRows(), []);
    // Two upserts claim the same source id: the second insert violates the primary key.
    const broken = {
      ...plan,
      upserts: [...plan.upserts, ...plan.upserts.map((draft) => ({
        ...draft, key: 'another-key',
      }))].map((draft) => ({ ...draft, sourceIds: ['dup-source'] })),
    };
    await expect(imports.apply(broken)).rejects.toThrow();
    await expect(imports.existingFoods()).resolves.toEqual([]);
  });

  it('appends, edits, lists, and deletes diary rows scoped to the account', async () => {
    const foods = new PostgresFoodStore(database);
    await foods.save(food());
    const diary = new PostgresDiaryStore(database);
    const entry = DiaryEntry.log({
      memberId: memberA,
      localDay: '2026-12-07',
      food: food(),
      grams: 100,
    });
    const entryId = await diary.appendRow(entry);
    expect((await diary.list(memberA, '2026-12-07'))[0]?.nutrient('calories')).toBe(130);
    // Member B reads none of member A's rows.
    await expect(diary.list(memberB, '2026-12-07')).resolves.toEqual([]);
    // Editing grams re-scales the stored snapshot by the same ratio.
    const updated = await diary.updateGrams(memberA, entryId, 200);
    expect(updated?.entry.grams).toBe(200);
    expect(updated?.entry.nutrient('calories')).toBe(260);
    await expect(diary.updateGrams(memberA, id('99'), 50)).resolves.toBeNull();
    await expect(diary.deleteEntry(memberA, id('99'))).resolves.toBe(false);
    await expect(diary.deleteEntry(memberA, entryId)).resolves.toBe(true);
    await expect(diary.list(memberA, '2026-12-07')).resolves.toEqual([]);
  });

  it('reads the member rows scoped to the member, for the owner share path', async () => {
    const foods = new PostgresFoodStore(database);
    await foods.save(food());
    const diary = new PostgresDiaryStore(database);
    await diary.append(DiaryEntry.log({
      memberId: memberA,
      localDay: '2026-12-07',
      food: food(),
      grams: 100,
    }));
    // The route checks the group and the share flag before this target-scoped read;
    // the database itself still never leaks a row to member B (008/FR-015).
    const shared = await diary.sharedRows(memberA, '2026-12-07');
    expect(shared).toHaveLength(1);
    expect(shared[0]!.entry.grams).toBe(100);
    await expect(diary.sharedRows(memberB, '2026-12-07')).resolves.toEqual([]);
  });

  it('exports and purges only the member rows (008/AC-015.6, AC-015.7)', async () => {
    const foods = new PostgresFoodStore(database);
    await foods.save(food());
    const diary = new PostgresDiaryStore(database);
    await diary.append(DiaryEntry.log({
      memberId: memberA,
      localDay: '2026-12-07',
      food: food(),
      grams: 100,
    }));
    await diary.append(DiaryEntry.log({
      memberId: memberB,
      localDay: '2026-12-07',
      food: food(),
      grams: 50,
    }));
    await expect(diary.exportRows(memberA)).resolves.toHaveLength(1);
    await diary.purge(memberA);
    await expect(diary.exportRows(memberA)).resolves.toEqual([]);
    // The other member's rows and the group remain (008/AC-015.7).
    await expect(diary.exportRows(memberB)).resolves.toHaveLength(1);
  });

  it('saves and reads nutrition settings and purges them', async () => {
    const settings = new PostgresNutritionSettingsStore(database);
    await expect(settings.read(memberA)).resolves.toBeNull();
    await settings.save(memberA, {
      factor: 1.9,
      factorEdited: false,
      goal: 'lose-fat',
      adjustmentKcal: -500,
      proteinRatePerKg: 2.2,
      fatShare: 0.25,
    });
    await expect(settings.read(memberA)).resolves.toEqual({
      factor: 1.9,
      factorEdited: false,
      goal: 'lose-fat',
      adjustmentKcal: -500,
      proteinRatePerKg: 2.2,
      fatShare: 0.25,
    });
    await settings.purge(memberA);
    await expect(settings.read(memberA)).resolves.toBeNull();
  });

  it('saves and reads one measurement row per day and purges it', async () => {
    const measurements = new PostgresMeasurementStore(database);
    await expect(measurements.read(memberA, '2026-12-07')).resolves.toBeNull();
    await measurements.save(memberA, '2026-12-07', {
      values: { waistCm: 84.5, chestMm: 12 },
      manualBodyFatPercent: null,
    });
    // A second save on the same day merges into the same row (008/AC-009.1).
    await measurements.save(memberA, '2026-12-07', {
      values: { waistCm: 84.5, chestMm: 12, thighMm: 20 },
      manualBodyFatPercent: 18,
    });
    const found = await measurements.read(memberA, '2026-12-07');
    expect(found?.values.waistCm).toBe(84.5);
    expect(found?.values.thighMm).toBe(20);
    expect(found?.values.neckCm).toBeNull();
    expect(found?.manualBodyFatPercent).toBe(18);
    await measurements.purge(memberA);
    await expect(measurements.read(memberA, '2026-12-07')).resolves.toBeNull();
  });

  it('exports every stored day of the member in order', async () => {
    const measurements = new PostgresMeasurementStore(database);
    await measurements.save(memberA, '2026-12-06', {
      values: { waistCm: 80 },
      manualBodyFatPercent: null,
    });
    await measurements.save(memberA, '2026-12-07', {
      values: { waistCm: 81 },
      manualBodyFatPercent: 21.4,
    });
    const rows = await measurements.exportRows(memberA);
    expect(rows.map((row) => row.localDay)).toEqual(['2026-12-06', '2026-12-07']);
    expect(rows[0]?.values.waistCm).toBe(80);
    expect(rows[1]?.manualBodyFatPercent).toBe(21.4);
    await expect(measurements.exportRows(memberB)).resolves.toEqual([]);
  });

  it('saves and reads the profile inputs sealed, keeps them private, and purges them', async () => {
    const vault = new HealthFieldVault({ k1: Buffer.alloc(32, 3) });
    const profiles = new PostgresProfileStore(database, vault, { now: () => new Date('2026-12-07T10:00:00Z') });
    await expect(profiles.read(memberA)).resolves.toEqual({
      biologicalSex: null, birthDay: null, heightCm: null, activity: null,
    });
    await profiles.save(memberA, {
      biologicalSex: 'male',
      birthDay: '1996-01-15',
      heightCm: 180,
      activity: 'sedentary',
    });
    await expect(profiles.read(memberA)).resolves.toEqual({
      biologicalSex: 'male', birthDay: '1996-01-15', heightCm: 180, activity: 'sedentary',
    });
    // Sex, birth day, and height are ciphertext at rest (001/NFR-001); activity is plain.
    const [stored] = await database.query('SELECT activity_level, sealed FROM profiles');
    const [row] = stored as { activity_level: string; sealed: string }[];
    expect(row!.activity_level).toBe('sedentary');
    expect(row!.sealed).toMatch(/^v1\.k1\./u);
    expect(row!.sealed).not.toMatch(/male|1996|180/u);
    // Member B of the same group reads neither the inputs nor the row (008/FR-015 pattern).
    await expect(profiles.read(memberB)).resolves.toEqual({
      biologicalSex: null, birthDay: null, heightCm: null, activity: null,
    });
    await expect(withAccount(database, memberB, async (transaction) => {
      const [rows] = await database.query('SELECT member_id FROM profiles', { transaction });
      return rows;
    })).resolves.toEqual([]);
    // An account without a member row reads empty inputs and saves nothing.
    await database.query('DELETE FROM members WHERE account_id = :memberB', { replacements: { memberB } });
    await profiles.save(memberB, {
      biologicalSex: 'female', birthDay: null, heightCm: 160, activity: null,
    });
    await expect(profiles.read(memberB)).resolves.toEqual({
      biologicalSex: null, birthDay: null, heightCm: null, activity: null,
    });
    await profiles.purge(memberA);
    await expect(profiles.read(memberA)).resolves.toEqual({
      biologicalSex: null, birthDay: null, heightCm: null, activity: null,
    });
  });

  it('reads the latest weight record up to the local day (008/FR-005)', async () => {
    const weights = new PostgresWeightStore(database);
    const now = new Date('2026-12-07T10:00:00Z');
    await weights.upsert(memberA, '2026-12-05', 82.5, now);
    await weights.upsert(memberA, '2026-12-08', 81.0, now);
    await expect(weights.latestUpTo(memberA, '2026-12-07')).resolves.toBe(82.5);
    await expect(weights.latestUpTo(memberA, '2026-12-09')).resolves.toBe(81.0);
    await expect(weights.latestUpTo(memberA, '2026-12-04')).resolves.toBeNull();
    await expect(weights.latestReading(memberA, '2026-12-07')).resolves.toEqual({
      weightKg: 82.5, localDay: '2026-12-05',
    });
    await expect(weights.latestReading(memberA, '2026-12-04')).resolves.toBeNull();
  });
});
