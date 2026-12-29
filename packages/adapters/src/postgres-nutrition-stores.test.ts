import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import type { Sequelize } from 'sequelize';
import {
  DiaryEntry,
  Food,
  FoodImporter,
  type MealSlot,
  Barcode,
  OwnFood,
  type SnapshotFoodRow,
} from '@x-nurse/domain';
import { dryRunDatabase } from './dry-run-database';
import { withAccount } from './group-access';
import HealthFieldVault from './health-field-vault';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresDiaryStore from './postgres-diary-store';
import PostgresFoodImportStore from './postgres-food-import-store';
import PostgresFoodShelfStore from './postgres-food-shelf-store';
import PostgresFoodStore from './postgres-food-store';
import PostgresMeasurementStore from './postgres-measurement-store';
import PostgresNutritionDayStore from './postgres-nutrition-day-store';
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
    expect((await store.memberReader().findByIds([id('1')]))[0]?.namePt).toBe('Arroz branco');
    expect((await store.publicReader().findById(id('1')))?.nameEn).toBe('White rice');
    expect(await store.listPublic('arroz')).toEqual([{
      id: id('1'),
      namePt: 'Arroz branco',
      nameEn: 'White rice',
      category: 'Grãos',
      macros: {
        calories: 130, protein: 2.7, carbohydrate: 28, fat: 0.3,
      },
      scientificName: null,
      duplicateName: false,
      glycemicCommunity: false,
      glycemicIndex: null,
      aliases: [],
      diets: null,
    }]);
    // Two published versions of one value: only the food page shows them, each with its label.
    await store.save(food({
      snapshot: {
        calories: 130, protein: 9, carbohydrate: 28, fat: 0.3,
      },
    }));
    expect((await store.listPublic('arroz'))[0]?.macros).toBeNull();
    await store.save(food());
    // Once launched, a food with no confirmed field is absent from the public list.
    await expect(store.listPublic('arroz', true)).resolves.toEqual([]);
    await store.save(food().withConfirmedField('calories'));
    // The macros wait for the confirmation of all four values (008/FR-014).
    expect((await store.listPublic('arroz', true))[0]?.macros).toBeNull();
    await store.save(['calories', 'protein', 'carbohydrate', 'fat'].reduce(
      (row, field) => row.withConfirmedField(field as 'calories'),
      food(),
    ));
    expect((await store.listPublic('arroz', true))[0]?.macros?.protein).toBe(2.7);
    // Retired: hidden from the member and the public roles, listed in the backoffice.
    await store.save(new Food({ ...food().props(), retired: true }));
    await expect(store.memberReader().findByIds([id('1')])).resolves.toEqual([]);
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

  it('023/FR-012 leftover pharmacopoeia food stays for the diary and leaves public surfaces', async () => {
    const store = new PostgresFoodStore(database);
    const leftover = food({
      id: id('9'),
      namePt: 'AKARAKARABBHA',
      nameEn: 'AKARAKARABBHA (Root)',
      category: 'Suplementos',
    }).withConfirmedField('calories');
    const ordinary = food({
      id: id('8'),
      namePt: 'Creatina em pó',
      category: 'Suplementos',
    }).withConfirmedField('calories');
    const identifierOnly = food({
      id: id('7'),
      namePt: 'Linhaça comum',
      category: 'Oleaginosas',
    }).withConfirmedField('calories');
    await store.save(leftover);
    await store.save(ordinary);
    await store.save(identifierOnly);
    await database.query(
      `INSERT INTO food_source_ids (source_id, food_id) VALUES
         (:leftoverSource, :leftoverId),
         (:ordinarySource, :ordinaryId),
         (:identifierSource, :identifierId)`,
      {
        replacements: {
          leftoverSource: 'api-i-anacyclus-pyrethrum',
          leftoverId: id('9'),
          ordinarySource: 'food-creatina',
          ordinaryId: id('8'),
          identifierSource: 'API-I-II-anacyclus-pyrethrum',
          identifierId: id('7'),
        },
      },
    );
    const listed = await store.listPublic();
    expect(listed.map((row) => row.id)).not.toContain(id('9'));
    expect(listed.map((row) => row.id)).toContain(id('8'));
    expect(listed.map((row) => row.id)).toContain(id('7'));
    expect((await store.listPublic('AKARAKARABBHA')).map((row) => row.id)).toEqual([]);
    await expect(store.listedFoodIds()).resolves.toEqual([id('7'), id('8')].sort());
    await expect(store.publicReader().findById(id('9'))).resolves.toBeNull();
    const leftoverFood = (await store.memberReader().findByIds([id('9')]))[0];
    expect(leftoverFood?.namePt).toBe('AKARAKARABBHA');
    expect(leftoverFood?.leftoverPharmacopoeia).toBe(true);
    expect((await store.search('AKARAKARABBHA')).map((row) => row.id)).toEqual([]);
    expect((await store.search('Creatina')).map((row) => row.id)).toContain(id('8'));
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
    const [memberView] = await store.memberReader().findByIds([id('1')]);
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
    await imports.apply(snapshotRows(), FoodImporter.plan);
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
    await imports.apply(snapshotRows(), FoodImporter.plan);
    const store = new PostgresFoodStore(database);
    const [existing] = await store.search('carioca');
    const confirmed = existing!.withConfirmedField('protein');
    await store.save(confirmed);
    // A later snapshot with a different protein keeps the confirmed working value.
    const refresh = snapshotRows().map((row) => ({
      ...row,
      nutrients: { ...row.nutrients, protein: 9.9 },
    }));
    const plan = await imports.apply(refresh, FoodImporter.plan);
    expect(plan.upserts.map((draft) => draft.key)).toEqual([existing!.id]);
    expect(plan.upserts[0]?.sourceIds).toEqual(['src-1', 'src-2']);
    const [after] = await store.search('carioca');
    expect(after!.workingValue('protein')).toBe(8.6);
    expect(after!.snapshotValue('protein')).toBe(9.9);
  });

  it('reports negative snapshot values as gaps and reads multi-flag rows back (008/AC-011.4)', async () => {
    const imports = new PostgresFoodImportStore(database);
    await imports.apply(snapshotRows(), FoodImporter.plan);
    await database.query(
      "UPDATE food_nutrients SET snapshot = -5 WHERE nutrient = 'calories'",
    );
    await database.query(
      "UPDATE foods SET flags = '{\"twin\",\"flagged\"}'",
    );
    await imports.apply(snapshotRows(), (rows, existing) => {
      expect(existing.flatMap((state) => state.gaps)).toContain('calories');
      const rawFlags: string[] = existing.flatMap((state) => state.flags);
      expect(rawFlags).toEqual(['twin', 'flagged']);
      return FoodImporter.plan(rows, existing);
    });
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
    await expect(imports.apply(snapshotRows(), () => broken)).rejects.toThrow();
    const [foods] = await database.query('SELECT id FROM foods');
    expect(foods).toEqual([]);
    await imports.apply(snapshotRows(), FoodImporter.plan);
    expect(await new PostgresFoodStore(database).search('carioca')).toHaveLength(1);
  });

  it('008/T-102 XNU-304 keeps one owner on an overlapping subset and accepts empty files', async () => {
    const imports = new PostgresFoodImportStore(database);
    expect((await imports.apply([], FoodImporter.plan)).upserts).toHaveLength(0);
    await imports.apply(snapshotRows(), FoodImporter.plan);
    const [first] = await new PostgresFoodStore(database).search('carioca');
    const again = await imports.apply(snapshotRows().slice(1), FoodImporter.plan);
    expect(again.upserts[0]?.key).toBe(first!.id);
    expect([...(again.upserts[0]?.sourceIds ?? [])].sort()).toEqual(['src-1', 'src-2']);
    expect(again.upserts[0]?.nameEn).toBe('Carioca beans');
    expect(again.upserts[0]?.aliases).toEqual(['Beans, carioca']);
    expect(await new PostgresFoodStore(database).search('carioca')).toHaveLength(1);
  });

  it('008/AC-014.10 preserves an omitted sibling and detaches a changed UUID source', async () => {
    const imports = new PostgresFoodImportStore(database);
    const [sourceA, sourceB] = snapshotRows();
    const a = { ...sourceA!, sourceId: '00000000-0000-4000-8000-000000000001' };
    const b = { ...sourceB!, sourceId: '00000000-0000-4000-8000-000000000002' };
    await imports.apply([a, b], FoodImporter.plan);
    await imports.apply([{ ...a, nutrients: { ...a.nutrients, protein: 10 } }], FoodImporter.plan);
    const [values] = await database.query(
      `SELECT s.source_id, f.id, f.name_en, n.working::float AS protein
         FROM foods f JOIN food_source_ids s ON f.id = s.food_id
         JOIN food_nutrients n ON f.id = n.food_id AND n.nutrient = 'protein'
        ORDER BY s.source_id`,
    );
    expect(values).toEqual([
      {
        source_id: a.sourceId,
        id: expect.not.stringMatching(a.sourceId),
        name_en: a.nameEn,
        protein: 10,
      },
      {
        source_id: b.sourceId, id: a.sourceId, name_en: b.nameEn, protein: 8.6,
      },
    ]);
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
    const entryId = (await diary.append([entry]))[0]!;
    await expect(diary.append([])).resolves.toEqual([]);
    expect((await diary.listRows(memberA, '2026-12-07'))[0]?.entry.nutrient('calories')).toBe(130);
    // Member B reads none of member A's rows.
    await expect(diary.listRows(memberB, '2026-12-07')).resolves.toEqual([]);
    // Editing grams re-scales the stored snapshot by the same ratio.
    const updated = await diary.edit(memberA, entryId, { grams: 200 });
    expect(updated?.entry.grams).toBe(200);
    expect(updated?.entry.nutrient('calories')).toBe(260);
    await expect(diary.edit(memberA, id('99'), { grams: 50 })).resolves.toBeNull();
    await expect(diary.deleteEntry(memberA, id('99'))).resolves.toBe(false);
    await expect(diary.deleteEntry(memberA, entryId)).resolves.toBe(true);
    await expect(diary.listRows(memberA, '2026-12-07')).resolves.toEqual([]);
  });

  it('reads the member rows scoped to the member, for the owner share path', async () => {
    const foods = new PostgresFoodStore(database);
    await foods.save(food());
    const diary = new PostgresDiaryStore(database);
    await diary.append([DiaryEntry.log({
      memberId: memberA,
      localDay: '2026-12-07',
      food: food(),
      grams: 100,
    })]);
    // The route checks the group and the share flag before this target-scoped read;
    // the database itself still never leaks a row to member B (008/FR-015).
    const shared = await diary.listRows(memberA, '2026-12-07');
    expect(shared).toHaveLength(1);
    expect(shared[0]!.entry.grams).toBe(100);
    await expect(diary.listRows(memberB, '2026-12-07')).resolves.toEqual([]);
  });

  it('exports and purges only the member rows (008/AC-015.6, AC-015.7)', async () => {
    const foods = new PostgresFoodStore(database);
    await foods.save(food());
    const diary = new PostgresDiaryStore(database);
    await diary.append([DiaryEntry.log({
      memberId: memberA,
      localDay: '2026-12-07',
      food: food(),
      grams: 100,
    })]);
    await diary.append([DiaryEntry.log({
      memberId: memberB,
      localDay: '2026-12-07',
      food: food(),
      grams: 50,
    })]);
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
    await expect(weights.latestReading(memberA, '2026-12-07')).resolves.toEqual({
      weightKg: 82.5, localDay: '2026-12-05', source: 'training',
    });
    await expect(weights.latestReading(memberA, '2026-12-04')).resolves.toBeNull();
    // Progress is the other place a weight is saved; the later record wins (014/FR-007).
    const progress = (day: string, weight: number, at: string) => withAccount(
      database,
      memberA,
      (transaction) => database.query(
        `INSERT INTO member_weights (group_id, member_id, local_day, weight_kg, updated_at)
         VALUES (:groupA, :row, :day, :weight, :at)`,
        {
          replacements: {
            groupA, row: id('a1'), day, weight, at,
          },
          transaction,
        },
      ),
    );
    await progress('2026-12-06', 82, '2026-12-06T10:00:00Z');
    await progress('2026-12-08', 80.5, '2026-12-08T22:00:00Z');
    await expect(weights.latestReading(memberA, '2026-12-07')).resolves.toEqual({
      weightKg: 82, localDay: '2026-12-06', source: 'progress',
    });
    await expect(weights.latestReading(memberA, '2026-12-09')).resolves.toEqual({
      weightKg: 80.5, localDay: '2026-12-08', source: 'progress',
    });
    // Another account of the same group never supplies the weight.
    await expect(weights.latestReading(memberB, '2026-12-09')).resolves.toBeNull();
  });

  it('keeps the meal, the time, and the order of a day (014/FR-001, FR-002)', async () => {
    await new PostgresFoodStore(database).save(food());
    const diary = new PostgresDiaryStore(database);
    const log = (localDay: string, mealSlot: MealSlot | null, eatenAt: string | null) => (
      DiaryEntry.log({
        memberId: memberA, localDay, food: food(), grams: 100, mealSlot, eatenAt,
      })
    );
    const ids = await diary.append([
      log('2026-12-07', 'lunch', null),
      log('2026-12-07', 'dinner', '20:00'),
      log('2026-12-07', 'breakfast', '07:30'),
    ]);
    const day = await diary.listRows(memberA, '2026-12-07');
    expect(day.map(({ id: entryId }) => entryId)).toEqual([ids[2]!, ids[1]!, ids[0]!]);
    expect(day[0]!.entry).toMatchObject({
      mealSlot: 'breakfast', eatenAt: '07:30', foodName: 'Arroz branco',
    });
    const moved = await diary.edit(memberA, ids[0]!, { mealSlot: 'supper', eatenAt: '23:00' });
    expect(moved?.entry).toMatchObject({ mealSlot: 'supper', eatenAt: '23:00', grams: 100 });
    expect((await diary.edit(memberA, ids[0]!, { mealSlot: null, eatenAt: null }))?.entry)
      .toMatchObject({ mealSlot: null, eatenAt: null });

    await expect(diary.previousMeals(memberA, '2026-12-08')).resolves.toEqual({
      breakfast: '2026-12-07', dinner: '2026-12-07',
    });
    await expect(diary.previousMeals(memberA, '2026-12-07')).resolves.toEqual({});
    const energy = await diary.caloriesByDay(memberA, '2026-12-01', '2026-12-31');
    expect([...energy]).toEqual([['2026-12-07', 390]]);
    await expect(diary.recentFoods(memberA, 5)).resolves.toEqual([
      { foodId: id('1'), ownFoodId: null, grams: 100 },
    ]);
    await expect(diary.recentFoods(memberB, 5)).resolves.toEqual([]);
  });

  it('finds a food without its accents, inside a category (014/FR-011)', async () => {
    const foods = new PostgresFoodStore(database);
    await foods.save(food({ namePt: 'Feijão com arroz' }));
    await foods.save(food({ id: id('2') }));
    const names = async (query: string, category: string | null = null) => (
      (await foods.search(query, category)).map((found) => found.namePt)
    );
    await expect(names('FEIJAO')).resolves.toEqual(['Feijão com arroz']);
    // The name that starts with the text comes first.
    await expect(names('arroz')).resolves.toEqual(['Arroz branco', 'Feijão com arroz']);
    await expect(names('arroz', 'Carnes')).resolves.toEqual([]);
    await expect(names('', 'Grãos')).resolves.toHaveLength(2);
    await expect(names('100%\\')).resolves.toEqual([]);
  });

  it('keeps targets, water, and goals by account (014/FR-006, FR-013)', async () => {
    const days = new PostgresNutritionDayStore(database);
    const target = {
      effectiveDay: '2026-12-05', calories: 2100, protein: 150.5, carbohydrate: 230, fat: 60,
    };
    await expect(days.upTo(memberA, '2026-12-07')).resolves.toBeNull();
    await days.record(memberA, target);
    await days.record(memberA, { ...target, calories: 2000 });
    await days.record(memberA, { ...target, effectiveDay: '2026-12-08' });
    await expect(days.upTo(memberA, '2026-12-07')).resolves.toEqual({ ...target, calories: 2000 });
    await expect(days.upTo(memberA, '2026-12-04')).resolves.toBeNull();
    await expect(days.between(memberA, '2026-12-06', '2026-12-09')).resolves.toHaveLength(1);

    await expect(days.day(memberA, '2026-12-07')).resolves.toEqual({ totalMl: 0, lastId: null });
    await days.add(memberA, '2026-12-07', 250);
    await days.add(memberA, '2026-12-07', 500);
    const water = await days.day(memberA, '2026-12-07');
    expect(water.totalMl).toBe(750);
    await expect(days.remove(memberB, water.lastId!)).resolves.toBeNull();
    await expect(days.remove(memberA, water.lastId!)).resolves.toBe(500);
    await expect(days.day(memberA, '2026-12-07')).resolves.toMatchObject({ totalMl: 250 });

    await expect(days.goal(memberA)).resolves.toBeNull();
    await days.setGoal(memberA, 2500);
    await expect(days.goal(memberA)).resolves.toBe(2500);
    await expect(days.goal(memberB)).resolves.toBeNull();
    const exported = await days.exportRows(memberA);
    expect(exported.targets).toHaveLength(2);
    expect(exported.water).toMatchObject([{ localDay: '2026-12-07', millilitres: 250 }]);
    await days.purge(memberA);
    await expect(days.exportRows(memberA)).resolves.toEqual({ targets: [], water: [] });
    await expect(days.goal(memberA)).resolves.toBeNull();
  });

  it('keeps own foods, favorites, and saved meals by account (014/FR-010..FR-012)', async () => {
    await new PostgresFoodStore(database).save(food());
    const shelf = new PostgresFoodShelfStore(database);
    const diary = new PostgresDiaryStore(database);
    const own = new OwnFood({
      id: id('70'),
      name: 'Barra',
      brand: null,
      portionGrams: 40,
      per100: { calories: 400, fiber: 10 },
      barcode: Barcode.parse('7891000315507'),
      labelSavedAt: new Date('2026-12-19T10:00:00Z'),
    });
    expect(await shelf.saveOwnFood(memberA, own, false)).toBe(true);
    await shelf.saveOwnFood(memberA, new OwnFood({
      id: own.id,
      name: 'Barra nova',
      brand: 'Marca',
      portionGrams: 45,
      per100: own.working(),
      barcode: own.barcode,
      labelSavedAt: own.labelSavedAt,
    }), false);
    await expect(shelf.ownFoods(memberA)).resolves.toHaveLength(1);
    expect(await shelf.findOwnByIds(memberA, [own.id])).toMatchObject([{
      name: 'Barra nova', brand: 'Marca', portionGrams: 45, barcode: own.barcode, labelSavedAt: own.labelSavedAt,
    }]);
    // A code stays on one food of the account until it is moved (021/FR-003).
    const twin = new OwnFood({
      id: id('71'),
      name: 'Gêmea',
      brand: null,
      portionGrams: 40,
      per100: {},
      barcode: own.barcode,
      labelSavedAt: own.labelSavedAt,
    });
    expect(await shelf.saveOwnFood(memberA, twin, false)).toBe(false);
    await expect(shelf.findOwnByIds(memberA, [twin.id])).resolves.toEqual([]);
    expect(await shelf.saveOwnFood(memberB, twin, false)).toBe(true);
    await shelf.deleteOwnFood(memberB, twin.id);
    expect(await shelf.saveOwnFood(memberA, twin, true)).toBe(true);
    expect((await shelf.findOwnByIds(memberA, [own.id]))[0]!.barcode).toBeNull();
    await shelf.deleteOwnFood(memberA, twin.id);
    await expect(shelf.saveOwnFood('nope', own, false)).rejects.toThrow();
    await expect(shelf.findOwnByIds(memberB, [own.id])).resolves.toEqual([]);

    const refs = [{ foodId: id('1'), ownFoodId: null }, { foodId: null, ownFoodId: own.id }];
    await shelf.setFavorite(memberA, refs[0]!, true);
    await shelf.setFavorite(memberA, refs[0]!, true);
    await shelf.setFavorite(memberA, refs[1]!, true);
    await expect(shelf.favorites(memberA)).resolves.toHaveLength(2);
    await shelf.setFavorite(memberA, refs[0]!, false);
    await expect(shelf.favorites(memberA)).resolves.toEqual([refs[1]!]);

    // Foods to avoid, own measures, and published ones by the source id (014/FR-046, FR-047).
    await shelf.setAvoided(memberA, refs[0]!, true);
    await expect(shelf.avoided(memberA)).resolves.toEqual([refs[0]!]);
    await expect(shelf.avoided(memberB)).resolves.toEqual([]);
    await shelf.setAvoided(memberA, refs[0]!, false);
    await expect(shelf.avoided(memberA)).resolves.toEqual([]);
    // 029/FR-030: the foods at home are one set for each account, written whole.
    await shelf.setHomeFoods(memberA, refs);
    await shelf.setHomeFoods(memberA, refs);
    expect(await shelf.homeFoods(memberA)).toHaveLength(2);
    expect(await shelf.homeFoods(memberA)).toEqual(expect.arrayContaining(refs));
    await expect(shelf.homeFoods(memberB)).resolves.toEqual([]);
    await shelf.setHomeFoods(memberB, [refs[0]!]);
    await shelf.setHomeFoods(memberA, [refs[1]!]);
    await expect(shelf.homeFoods(memberA)).resolves.toEqual([refs[1]!]);
    // A set that cannot be written leaves the one before it.
    await expect(shelf.setHomeFoods(memberA, [{ foodId: id('999'), ownFoodId: null }]))
      .rejects.toThrow();
    await expect(shelf.homeFoods(memberA)).resolves.toEqual([refs[1]!]);
    await shelf.setHomeFoods(memberA, []);
    await expect(shelf.homeFoods(memberA)).resolves.toEqual([]);
    await expect(shelf.homeFoods(memberB)).resolves.toEqual([refs[0]!]);
    await shelf.purge(memberB);
    await expect(shelf.homeFoods(memberB)).resolves.toEqual([]);
    await database.query(`INSERT INTO food_source_ids (source_id, food_id)
      VALUES ('533908b1-393c-41c0-8343-2bca31928050', '${id('1')}') ON CONFLICT DO NOTHING`);
    const measure = {
      ...refs[0]!, id: id('90'), label: 'pote', grams: 180, source: null,
    };
    await shelf.addMeasure(memberA, measure);
    const measures = await shelf.measures(memberA);
    expect(measures[0]).toEqual(measure);
    expect(measures.find(({ label }) => label === 'colher de sopa')).toMatchObject({
      id: null, foodId: id('1'), grams: 25, source: { page: 35 },
    });
    expect((await shelf.measures(memberB)).every((one) => one.id === null)).toBe(true);
    await expect(shelf.deleteMeasure(memberB, measure.id)).resolves.toBe(false);
    await expect(shelf.deleteMeasure(memberA, measure.id)).resolves.toBe(true);

    const meal = {
      id: id('80'),
      name: 'Almoço',
      yieldPortions: null,
      items: [
        { ...refs[0]!, foodName: 'Arroz branco', grams: 120 },
        { ...refs[1]!, foodName: 'Barra nova', grams: 45 },
      ],
    };
    await shelf.addMeal(memberA, meal);
    const recipe = { ...meal, name: 'Marmita', yieldPortions: 2 };
    await expect(shelf.replaceMeal(memberB, recipe)).resolves.toBe(false);
    await expect(shelf.replaceMeal(memberA, recipe)).resolves.toBe(true);
    await expect(shelf.savedMeals(memberA)).resolves.toEqual([recipe]);
    expect((await shelf.savedMeals(memberA))[0]!.items.map((item) => item.foodName))
      .toEqual(['Arroz branco', 'Barra nova']);
    await expect(shelf.savedMeals(memberB)).resolves.toEqual([]);
    await expect(shelf.deleteMeal(memberB, id('80'))).resolves.toBeNull();

    // A deleted own food leaves the logged entry with its name and nutrients (014/FR-004).
    await diary.append([DiaryEntry.log({
      memberId: memberA, localDay: '2026-12-07', food: own, grams: 40,
    })]);
    await expect(shelf.deleteOwnFood(memberA, own.id)).resolves.toBe(true);
    const [kept] = await diary.listRows(memberA, '2026-12-07');
    expect(kept!.entry).toMatchObject({ foodId: null, ownFoodId: null, foodName: 'Barra' });
    expect(kept!.entry.nutrient('calories')).toBe(160);
    await expect(shelf.favorites(memberA)).resolves.toEqual([]);
    expect((await shelf.savedMeals(memberA))[0]!.items).toHaveLength(1);
    await expect(shelf.deleteMeal(memberA, id('80'))).resolves.toEqual({ diets: [], planned: [] });

    // A deleted meal comes back with its ties, and only them (029/FR-005).
    const plan = (day: string, name: string, mealId: string | null) => withAccount(
      database,
      memberA,
      (transaction) => database.query(
        `INSERT INTO planned_dishes (account_id, local_day, meal_slot, name, saved_meal_id, scale)
         VALUES (:memberA, :day, 'lunch', :name, :mealId, 1)`,
        {
          replacements: {
            memberA, day, name, mealId,
          },
          transaction,
        },
      ),
    );
    const pot = { ...recipe, items: recipe.items.slice(0, 1) };
    const ties = {
      diets: ['dash', 'vegana'],
      planned: [{ localDay: '2027-01-04', mealSlot: 'lunch', name: 'Nome antigo' }],
    };
    await expect(shelf.restoreMeal(memberA, pot, { ...ties, planned: [] })).resolves.toBe(true);
    await plan('2027-01-04', 'Nome antigo', pot.id);
    await plan('2027-01-05', pot.name, null);
    await expect(shelf.deleteMeal(memberA, pot.id)).resolves.toEqual(ties);
    await expect(shelf.restoreMeal(memberA, pot, ties)).resolves.toBe(true);
    // A second try finds it back, and another member cannot take the id.
    await expect(shelf.restoreMeal(memberA, pot, ties)).resolves.toBe(true);
    await expect(shelf.restoreMeal(memberB, pot, ties)).resolves.toBe(false);
    await expect(shelf.savedMeals(memberA)).resolves.toEqual([pot]);
    await expect(shelf.deleteMeal(memberA, pot.id)).resolves.toEqual(ties);
    await shelf.purge(memberA);
    await expect(shelf.ownFoods(memberA)).resolves.toEqual([]);
  });
});
