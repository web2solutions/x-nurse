import { createRequire } from 'node:module';
import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import type { QueryInterface, Sequelize } from 'sequelize';
import { DiaryEntry } from '@x-nurse/domain';
import { dryRunDatabase } from './dry-run-database';
import { withAccount } from './group-access';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresDiaryStore from './postgres-diary-store';
import PostgresPlanStore from './postgres-plan-store';

type Migration = {
  up(input: { context: QueryInterface }): Promise<void>;
  down(input: { context: QueryInterface }): Promise<void>;
};

const migration = createRequire(import.meta.url)(
  '../migrations/20261218120000-nutrition-plan.cjs',
) as Migration;

const group = '11111111-1111-4111-8111-111111111111';
const memberA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const memberB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ownId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const itemId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const meal = { localDay: '2026-12-18', mealSlot: 'lunch' } as const;
const item = {
  ...meal, id: itemId, foodId: null, ownFoodId: ownId, foodName: 'Barra', grams: 40,
};
const entry = DiaryEntry.restore({
  memberId: memberA,
  localDay: meal.localDay,
  foodId: null,
  ownFoodId: ownId,
  foodName: 'Barra',
  grams: 40,
  nutrients: { calories: 160 },
  mealSlot: 'lunch',
  eatenAt: null,
});

describe('nutrition plan store (014/FR-041 to FR-044, FR-048)', () => {
  let database: Sequelize;
  let diary: PostgresDiaryStore;
  let plans: PostgresPlanStore;

  beforeEach(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    await database.query(`INSERT INTO groups (id, group_id) VALUES ('${group}', '${group}')`);
    await database.query(
      `INSERT INTO accounts (id, group_id, email, time_zone, email_confirmed_at) VALUES
         ('${memberA}', '${group}', 'a@example.com', 'UTC', now()),
         ('${memberB}', '${group}', 'b@example.com', 'UTC', now())`,
    );
    await withAccount(database, memberA, (transaction) => database.query(
      `INSERT INTO own_foods (id, account_id, name, portion_grams, per_100)
       VALUES ('${ownId}', '${memberA}', 'Barra', 40, '{}')`,
      { transaction },
    ));
    diary = new PostgresDiaryStore(database);
    plans = new PostgresPlanStore(database, diary);
  }, 60_000);

  afterEach(async () => {
    await database.close();
  });

  it('closes a meal once, even when it is asked twice', async () => {
    await plans.replace(memberA, [meal], [item]);
    // The test database has one connection, so the two calls run one after the other.
    const close = () => plans.close(memberA, { ...meal, outcome: 'eaten' }, [entry], [item]);
    expect([await close(), await close()]).toEqual(['written', 'closed']);
    expect(await diary.listRows(memberA, meal.localDay)).toHaveLength(1);
    // A closed meal keeps its plan, and its grams.
    expect(await plans.replace(memberA, [meal], [])).toBe('closed');
    expect(await plans.setGrams(memberA, meal.localDay, [{ id: itemId, grams: 80 }])).toBe(false);
    expect(await plans.items(memberA, meal.localDay, meal.localDay)).toEqual([item]);
    expect(await plans.reopen(memberA, meal)).toBe(true);
    expect(await diary.listRows(memberA, meal.localDay)).toEqual([]);
    expect(await plans.setGrams(memberA, meal.localDay, [
      { id: itemId, grams: 80 }, { id: memberB, grams: 1 },
    ])).toBe(false);
    expect(await plans.setGrams(memberA, meal.localDay, [{ id: itemId, grams: 80 }])).toBe(true);
  });

  it('029/AC-005.4 undoes a write only while the plan is what that write left', async () => {
    const now = () => plans.items(memberA, meal.localDay, meal.localDay);
    const other = { ...item, id: memberB };
    const left = [{ id: itemId, grams: item.grams }];
    expect(await plans.replace(memberA, [meal], [item], [])).toBe('written');
    // Another device changes the grams, and then the food.
    expect(await plans.setGrams(memberA, meal.localDay, [{ id: itemId, grams: 80 }], left))
      .toBe(true);
    expect(await plans.replace(memberA, [meal], [], left)).toBe('changed');
    expect(await plans.setGrams(memberA, meal.localDay, [{ id: itemId, grams: 90 }], left))
      .toBe(false);
    expect(await now()).toEqual([{ ...item, grams: 80 }]);
    expect(await plans.replace(memberA, [meal], [other])).toBe('written');
    expect(await plans.replace(memberA, [meal], [], [{ id: itemId, grams: 80 }])).toBe('changed');
    expect(await plans.replace(memberA, [meal], [item], [])).toBe('changed');
    expect(await now()).toEqual([other]);
    expect(await plans.replace(memberA, [meal], [], [{ id: memberB, grams: other.grams }]))
      .toBe('written');
    expect(await now()).toEqual([]);
  });

  it('029/FR-021 keeps the dish of a meal until the meal changes, and to one account', async () => {
    const saved = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
    const fill = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
    await withAccount(database, memberA, (transaction) => database.query(
      `INSERT INTO saved_meals (id, account_id, name, yield_portions)
       VALUES ('${saved}', '${memberA}', 'Prato da casa', 2)`,
      { transaction },
    ));
    const ref = { recipeId: null, savedMealId: saved };
    expect(await plans.dishName(memberA, ref)).toBe('Prato da casa');
    expect(await plans.dishName(memberB, ref)).toBeNull();
    expect(await plans.dishName(memberA, { recipeId: saved, savedMealId: null })).toBeNull();
    const dish = {
      ...meal, ...ref, name: 'Prato da casa', scale: 1.5, fillId: fill,
    };
    const dishes = () => plans.dishes(memberA, meal.localDay, meal.localDay);
    await plans.replace(memberA, [meal], [item], undefined, [dish]);
    expect(await dishes()).toEqual([dish]);
    expect(await plans.dishes(memberB, meal.localDay, meal.localDay)).toEqual([]);
    expect((await plans.exportRows(memberA)).dishes).toEqual([dish]);
    // New grams make the meal the member's own. A refused write leaves the mark.
    await plans.setGrams(memberA, meal.localDay, [{ id: memberB, grams: 1 }]);
    expect(await dishes()).toEqual([dish]);
    await plans.setGrams(memberA, meal.localDay, [{ id: itemId, grams: 80 }]);
    expect(await dishes()).toEqual([{ ...dish, fillId: null }]);
    await withAccount(database, memberA, (transaction) => (
      database.query('DELETE FROM saved_meals', { transaction })
    ));
    expect(await dishes()).toEqual([{ ...dish, savedMealId: null, fillId: null }]);
    await plans.replace(memberA, [meal], [item]);
    expect(await dishes()).toEqual([]);
    await plans.replace(memberA, [meal], [item], undefined, [{ ...dish, savedMealId: null }]);
    await plans.purge(memberB);
    expect(await dishes()).toHaveLength(1);
    await plans.purge(memberA);
    expect(await dishes()).toEqual([]);
  });

  it('029/FR-012 closes a meal only while its plan is what was seen', async () => {
    await plans.replace(memberA, [meal], [item]);
    const close = (seen: { id: string; grams: number }[]) => (
      plans.close(memberA, { ...meal, outcome: 'eaten' }, [entry], seen)
    );
    expect(await close([{ ...item, grams: 41 }])).toBe('changed');
    expect(await close([{ ...item, id: memberB }])).toBe('changed');
    expect(await diary.listRows(memberA, meal.localDay)).toEqual([]);
    expect(await close([item])).toBe('written');
  });

  it('029/FR-023 undoing a fill leaves a meal whose grams changed after it', async () => {
    const fill = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
    const dinner = { ...meal, mealSlot: 'dinner' as const };
    const dish = {
      recipeId: null, savedMealId: null, name: 'Prato', scale: 1, fillId: fill,
    };
    await plans.fill(
      memberA,
      [item, { ...item, ...dinner, id: memberB }],
      [{ ...meal, ...dish }, { ...dinner, ...dish }],
    );
    await plans.setGrams(memberA, meal.localDay, [{ id: itemId, grams: 80 }]);
    expect(await plans.unfill(memberA, fill)).toBe(1);
    expect(await plans.items(memberA, meal.localDay, meal.localDay))
      .toEqual([{ ...item, grams: 80 }]);
    expect(await plans.unfill(memberA, fill)).toBeNull();
  });

  it('029/AC-005.4 a copy answers what it wrote over, and stops at a closed meal', async () => {
    const other = { ...item, id: memberB, grams: 10 };
    const put = (one: typeof item) => () => ({ meals: [meal], items: [one], dishes: [] });
    expect(await plans.overwrite(memberA, [meal.localDay], put(item)))
      .toEqual({ items: [], dishes: [] });
    expect(await plans.overwrite(memberA, [meal.localDay], (source) => {
      // The source is read under the same lock as the write.
      expect(source).toEqual({ items: [item], dishes: [] });
      return put(other)();
    })).toEqual({ items: [item], dishes: [] });
    await plans.close(memberA, { ...meal, outcome: 'eaten' }, [entry], [other]);
    expect(await plans.overwrite(memberA, [meal.localDay], put(item))).toBeNull();
  });

  it('writes neither the diary nor the outcome when one of them fails', async () => {
    await plans.replace(memberA, [meal], [item]);
    const broken = { ...meal, outcome: 'other' as 'eaten' };
    await expect(plans.close(memberA, broken, [entry], [item])).rejects.toThrow(/check constraint/u);
    expect(await diary.listRows(memberA, meal.localDay)).toEqual([]);
    expect(await plans.closed(memberA, meal.localDay, meal.localDay)).toEqual([]);
  });

  it('keeps the name of a deleted own food, and everything to one account', async () => {
    await plans.replace(memberA, [meal], [item]);
    await plans.tick(memberA, '2026-12-14', ownId, true);
    await withAccount(database, memberA, (transaction) => (
      database.query('DELETE FROM own_foods', { transaction })
    ));
    expect(await plans.items(memberA, meal.localDay, meal.localDay))
      .toEqual([{ ...item, ownFoodId: null }]);
    expect(await plans.exportRows(memberB)).toEqual({
      items: [], outcomes: [], dishes: [], shopping: [],
    });
    expect(await plans.ticks(memberB, '2026-12-14')).toEqual(new Set());
    await plans.purge(memberB);
    expect((await plans.exportRows(memberA)).items).toHaveLength(1);
    await expect(withAccount(database, memberB, (transaction) => database.query(
      `INSERT INTO shopping_ticks (account_id, week_start, food_key)
       VALUES ('${memberA}', '2026-12-14', 'x')`,
      { transaction },
    ))).rejects.toThrow(/row-level security/u);
  });

  it('undoes and applies itself again', async () => {
    const context = database.getQueryInterface();
    await migration.down({ context });
    await expect(database.query('SELECT 1 FROM plan_items')).rejects.toThrow(/does not exist/u);
    await migration.up({ context });
    expect(await plans.items(memberA, meal.localDay, meal.localDay)).toEqual([]);
  });
});
