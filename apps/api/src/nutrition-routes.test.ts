import { describe, expect, it } from 'bun:test';
import {
  hashPassword, migrateUp, migrationsDirectory,
  PostgresFoodStore, PostgresMeasurementStore, PostgresWeightStore,
} from '@x-nurse/adapters';
import { dryRunDatabase } from '@x-nurse/adapters/testing';
import { Food } from '@x-nurse/application';
import type { Sequelize } from 'sequelize';
import Application from './application';
import listenForTest from './listen-for-test';

const env = {
  DATABASE_URL: 'postgres://unused',
  ALLOWED_ORIGINS: 'http://127.0.0.1:5176',
  ACCESS_TOKEN_SECRET: 'test-only-access-secret-0123456789abcdef',
  APP_ORIGIN: 'http://127.0.0.1:5176',
  MAILPIT_URL: 'http://mail.test',
  OPERATOR_SECRET_KEY: Buffer.alloc(32, 3).toString('base64'),
  HEALTH_FIELD_KEYS: `k1:${Buffer.alloc(32, 4).toString('base64')}`,
  JOB_SECRET: 'test-only-job-secret-0123456789abcdef',
  SITE_URL: 'http://127.0.0.1:3100',
  SITE_REFRESH_SECRET: 'test-only-refresh-secret-0123456789abcdef',
};

const EDITOR_ID = '00000000-0000-4000-8000-000000000721';
const FINANCE_ID = '00000000-0000-4000-8000-000000000722';
const MISSING_ID = '00000000-0000-4000-8000-000000000799';

type Rig = {
  base: string;
  database: Sequelize;
  application: Application;
  sent: string[];
};

const mealReader = {
  MEAL_READER_URL: 'http://reader.test/meal', MEAL_READER_KEY: 'reader-test-key',
};

/** What the Claude API answers for a list of foods. */
const claudeAnswer = (foods: unknown[]) => JSON.stringify({
  stop_reason: 'end_turn',
  content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: JSON.stringify({ foods }) }],
});

async function startRig(extra: Record<string, string> = {}, answer = '{}'): Promise<Rig> {
  const database = await dryRunDatabase();
  await migrateUp(database, migrationsDirectory);
  const sent: string[] = [];
  const application = new Application({ ...env, ...extra }, {
    open: () => database,
    fetch: async (url, init) => {
      sent.push(String(init.body));
      return new Response(url.startsWith(mealReader.MEAL_READER_URL) ? answer : '{}', {
        status: 200, headers: { 'content-type': 'application/json' },
      });
    },
  });
  const base = await listenForTest(application);
  return {
    base, database, application, sent,
  };
}

async function stopRig(rig: Rig): Promise<void> {
  await rig.application.stop();
}

type Caller = (method: string, path: string, token?: string, body?: unknown) => Promise<Response>;

function callerOf(base: string): Caller {
  return (method, path, token, body) => fetch(`${base}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

/** Signs a member up, confirms the e-mail, and returns the access token. */
async function member(call: Caller, sent: string[], email: string): Promise<string> {
  const before = sent.length;
  const credentials = { email, password: 'correct horse battery', timeZone: 'UTC' };
  expect((await call('POST', '/v1/app/auth/sign-up', undefined, credentials)).status).toBe(202);
  const link = /confirmar#([\w-]+)/u.exec(JSON.parse(sent[before]!).Text as string);
  expect((await call('POST', '/v1/app/auth/confirm', undefined, { token: link![1] })).status).toBe(200);
  const signed = await call('POST', '/v1/app/auth/sign-in', undefined, credentials);
  return (await signed.json() as { accessToken: string }).accessToken;
}

/** Decodes the account id of a member access token (test-only helper). */
function accountId(token: string): string {
  const payload = JSON.parse(
    Buffer.from(token.split('.')[1]!, 'base64url').toString('utf8'),
  ) as { sub: string };
  return payload.sub;
}

/** Seeds one shared food with per-100 g values; the id is the answer. */
async function seedFood(database: Sequelize, confirmedFields: string[] = []): Promise<string> {
  const foods = new PostgresFoodStore(database);
  const id = foods.nextId();
  await foods.save(new Food({
    id,
    namePt: 'Arroz branco',
    nameEn: 'White rice',
    category: 'Grãos',
    retired: false,
    flags: [],
    servingUnit: 'g',
    servingSizeGrams: 100,
    servingMarkedDefault: false,
    snapshotServingUnit: 'g',
    snapshotServingSizeGrams: 100,
    confirmedFields,
    snapshot: {
      calories: 130, protein: 5, carbohydrate: 20, fat: 3,
    },
    working: {
      calories: 130, protein: 5, carbohydrate: 20, fat: 3,
    },
  }));
  return id;
}

/** Seeds one catalog editor and one finance operator; returns their sign-in helper. */
async function seedOperators(database: Sequelize, call: Caller): Promise<{
  editor: string;
  finance: string;
}> {
  const hash = await hashPassword('operator long password');
  await database.query(
    `INSERT INTO operators (id, email, password_hash, roles) VALUES
     ('${EDITOR_ID}', 'editor@example.com', :hash, ARRAY['catalog editor']),
     ('${FINANCE_ID}', 'finance@example.com', :hash, ARRAY['affiliate finance'])`,
    { replacements: { hash } },
  );
  const signIn = async (email: string) => {
    const answer = await call('POST', '/v1/admin/auth/sign-in', undefined, {
      email, password: 'operator long password',
    });
    return (await answer.json() as { token: string }).token;
  };
  return { editor: await signIn('editor@example.com'), finance: await signIn('finance@example.com') };
}

/** The UTC local day of the rig clock, matching the member's time zone. */
function today(): string {
  return new Date().toISOString().slice(0, 10);
}

describe('nutrition routes (008/T-103)', () => {
  it('runs the member flow: search, diary, shared diary, export, and deletion', async () => {
    const rig = await startRig();
    const call = callerOf(rig.base);
    try {
      const token = await member(call, rig.sent, 'nina@example.com');
      const other = await member(call, rig.sent, 'other@example.com');
      const memberId = accountId(token);
      const foodId = await seedFood(rig.database);

      const found = await call('GET', '/v1/app/nutrition/foods?q=arroz', token);
      expect(found.status).toBe(200);
      const { foods } = await found.json() as { foods: Record<string, unknown>[] };
      expect(foods).toHaveLength(1);
      expect(foods[0]).toMatchObject({ id: foodId, namePt: 'Arroz branco' });

      // Log 2 oz of the food; the stored grams follow the portion (008/AC-002.1).
      const logged = await call('POST', '/v1/app/nutrition/diary', token, {
        foodId, quantity: 2, unit: 'oz',
      });
      expect(logged.status).toBe(201);
      const entry = await logged.json() as {
        id: string;
        grams: number;
        foodName: string | null;
        nutrients: Record<string, number | null>;
      };
      expect(entry.grams).toBeCloseTo(56.699, 3);
      expect(entry.foodName).toBe('Arroz branco');
      expect(entry.nutrients.calories).toBeCloseTo(73.7087, 4);

      const diary = await call('GET', '/v1/app/nutrition/diary', token);
      const diaryBody = await diary.json() as {
        localDay: string;
        entries: { id: string; nutrients: Record<string, number | null> }[];
      };
      expect(diaryBody.localDay).toBe(today());
      expect(diaryBody.entries.map((row) => row.id)).toEqual([entry.id]);

      // Naming another member refuses the write (008/AC-015.3).
      expect((await call('POST', '/v1/app/nutrition/diary', token, {
        foodId, quantity: 100, unit: 'g', memberId: accountId(other),
      })).status).toBe(403);
      expect((await call('POST', '/v1/app/nutrition/diary', token, {
        foodId, quantity: 100, unit: 'g', memberId,
      })).status).toBe(201);

      // Editing grams re-scales the stored snapshot by the same ratio.
      const edited = await call('PATCH', `/v1/app/nutrition/diary/${entry.id}`, token, {
        grams: 100,
      });
      expect(edited.status).toBe(200);
      expect((await edited.json() as { nutrients: Record<string, number | null> })
        .nutrients.calories).toBeCloseTo(130, 3);
      expect((await call('PATCH', `/v1/app/nutrition/diary/${MISSING_ID}`, token, {
        grams: 50,
      })).status).toBe(404);

      // The share flag off denies the owner read; the flag on shows the diary.
      expect((await call('GET', `/v1/app/nutrition/shared/${memberId}/diary`, token)).status)
        .toBe(403);
      expect((await call('GET', `/v1/app/nutrition/shared/${MISSING_ID}/diary`, token)).status)
        .toBe(403);
      expect((await call('PUT', '/v1/app/training/share', token, { shareWithOwner: true })).status)
        .toBe(200);
      const shared = await call('GET', `/v1/app/nutrition/shared/${memberId}/diary`, token);
      expect(shared.status).toBe(200);
      expect((await shared.json() as { entries: { id: string }[] }).entries)
        .toHaveLength(2);

      // Export carries the diary, no stored settings, and no measurements yet.
      const exported = await call('GET', '/v1/app/nutrition/export', token);
      const exportedBody = await exported.json() as {
        diary: { id: string }[];
        settings: unknown;
        measurements: unknown[];
      };
      expect(exportedBody.diary).toHaveLength(2);
      expect(exportedBody.settings).toBeNull();
      expect(exportedBody.measurements).toEqual([]);

      // Deleting one entry removes only it; deleting the member data purges the rest.
      expect((await call('DELETE', `/v1/app/nutrition/diary/${entry.id}`, token)).status).toBe(204);
      expect((await call('DELETE', `/v1/app/nutrition/diary/${entry.id}`, token)).status).toBe(404);
      expect((await call('DELETE', '/v1/app/nutrition/data', token)).status).toBe(204);
      const afterDelete = await call('GET', '/v1/app/nutrition/diary', token);
      expect((await afterDelete.json() as { entries: unknown[] }).entries).toEqual([]);
      const otherDiary = await call('GET', '/v1/app/nutrition/diary', other);
      expect(otherDiary.status).toBe(200);
    } finally {
      await stopRig(rig);
    }
  }, 120_000);

  it('computes the target, merges settings, and refuses bad measurements', async () => {
    const rig = await startRig();
    const call = callerOf(rig.base);
    try {
      const token = await member(call, rig.sent, 'tomas@example.com');
      const memberId = accountId(token);

      // Missing inputs name themselves instead of inventing a number (008/AC-005.2).
      const empty = await call('GET', '/v1/app/nutrition/target', token);
      const emptyTarget = await empty.json() as {
        basalRate: number | null;
        missing: string[];
        target: unknown;
      };
      expect(emptyTarget.basalRate).toBeNull();
      expect(emptyTarget.target).toBeNull();
      expect(emptyTarget.missing).toEqual(['biologicalSex', 'dateOfBirth', 'height', 'weight']);

      // Profile + an earlier weight record resolve to the Mifflin basal rate (008/AC-005.1).
      // Born on 1 January, counted from the member's own day: 30 years old on every date.
      const diary = await call('GET', '/v1/app/nutrition/diary', token);
      const { localDay } = await diary.json() as { localDay: string };
      const birthDay = `${Number(localDay.slice(0, 4)) - 30}-01-01`;
      expect((await call('PUT', '/v1/app/nutrition/profile', token, {
        biologicalSex: 'male', birthDay, heightCm: 180, activity: 'sedentary',
      })).status).toBe(200);
      await new PostgresWeightStore(rig.database).upsert(memberId, '2026-12-05', 80, new Date());
      const resolved = await call('GET', '/v1/app/nutrition/target', token);
      const targetBody = await resolved.json() as {
        basalRate: number;
        settings: { factor: number };
        target: {
          dayCalories: number;
          proteinGrams: number;
          fatGrams: number;
          carbohydrateGrams: number;
          inconsistent: boolean;
        };
      };
      expect(targetBody.basalRate).toBe(1780);
      expect(targetBody).toMatchObject({ weightKg: 80, weightDay: '2026-12-05' });
      expect(targetBody.settings.factor).toBe(1.2);
      expect(targetBody.target.dayCalories).toBe(2136);
      expect(targetBody.target.proteinGrams).toBe(144);
      expect(targetBody.target.fatGrams).toBe(71.2);
      expect(targetBody.target.carbohydrateGrams).toBe(229.8);
      expect(targetBody.target.inconsistent).toBe(false);

      // Settings: the factor edit persists, the goal choice resets the preset, and
      // the individual edit overrides the preset of the same patch (008/AC-006.1).
      expect((await call('PUT', '/v1/app/nutrition/settings', token, { adjustmentKcal: -100 }))
        .status).toBe(200);
      expect((await call('PUT', '/v1/app/nutrition/settings', token, { factor: 3 })).status)
        .toBe(400);
      expect((await call('PUT', '/v1/app/nutrition/settings', token, { factor: 1.5 })).status)
        .toBe(200);
      const withGoal = await call('PUT', '/v1/app/nutrition/settings', token, {
        goal: 'lose-fat', proteinRatePerKg: 2.4,
      });
      expect(await withGoal.json()).toMatchObject({
        factor: 1.5,
        factorEdited: true,
        goal: 'lose-fat',
        adjustmentKcal: -500,
        proteinRatePerKg: 2.4,
        fatShare: 0.25,
      });
      expect((await call('PUT', '/v1/app/nutrition/settings', token, { goal: 'maintain' })).status)
        .toBe(200);
      const settingsBody = await (await call('GET', '/v1/app/nutrition/settings', token))
        .json() as { factor: number; adjustmentKcal: number; proteinRatePerKg: number };
      expect(settingsBody).toMatchObject({ factor: 1.5, adjustmentKcal: 0, proteinRatePerKg: 1.8 });

      // Measurements: out-of-range values refuse the whole save (008/AC-009.2).
      const saved = await call('PUT', '/v1/app/nutrition/measurements', token, {
        values: { waistCm: 84.5, chestMm: 12 },
        manualBodyFatPercent: 18,
      });
      expect(saved.status).toBe(200);
      expect((await call('PUT', '/v1/app/nutrition/measurements', token, {
        values: { waistCm: 0 },
      })).status).toBe(400);
      expect((await call('PUT', '/v1/app/nutrition/measurements', token, {
        values: { thighMm: 101 },
      })).status).toBe(400);
      const merged = await call('PUT', '/v1/app/nutrition/measurements', token, {
        values: { thighMm: 20 },
      });
      const mergedBody = await merged.json() as {
        values: Record<string, number | null>;
        manualBodyFatPercent: number | null;
      };
      expect(mergedBody.values.waistCm).toBe(84.5);
      expect(mergedBody.values.thighMm).toBe(20);
      expect(mergedBody.manualBodyFatPercent).toBe(18);

      const measurements = await call('GET', '/v1/app/nutrition/measurements', token);
      expect((await measurements.json() as { values: Record<string, number | null> })
        .values.waistCm).toBe(84.5);

      // Body fat: every formula whose inputs exist, each labeled (008/AC-008.1).
      const bodyFat = await call('GET', '/v1/app/nutrition/body-fat', token);
      const { results } = await bodyFat.json() as {
        results: { formula: string; percent: number; leanMassKg: number | null }[];
      };
      const formulas = results.map((row) => row.formula);
      expect(formulas).toContain('manual');
      expect(formulas).toContain('deurenberg');
      expect(results.find((row) => row.formula === 'manual')?.percent).toBe(18);
      expect(results.find((row) => row.formula === 'deurenberg')?.percent).toBeGreaterThan(0);

      // Age edges (008/FR-005): a birth day seven days ahead counts one year less;
      // a birth day in the future answers no age at all.
      const ahead = new Date(Date.now() + 7 * 86_400_000);
      const monthDay = `${String(ahead.getUTCMonth() + 1).padStart(2, '0')}-${String(ahead.getUTCDate()).padStart(2, '0')}`;
      expect((await call('PUT', '/v1/app/nutrition/profile', token, {
        biologicalSex: 'male',
        birthDay: `${ahead.getUTCFullYear() - 30}-${monthDay}`,
        heightCm: 180,
        activity: 'sedentary',
      })).status).toBe(200);
      expect((await call('GET', '/v1/app/nutrition/body-fat', token)).status).toBe(200);
      expect((await call('PUT', '/v1/app/nutrition/profile', token, {
        biologicalSex: 'male',
        birthDay: `${new Date().getUTCFullYear() + 1}-01-01`,
        heightCm: 180,
        activity: 'sedentary',
      })).status).toBe(200);
      expect((await call('GET', '/v1/app/nutrition/body-fat', token)).status).toBe(200);
      expect((await call('PUT', '/v1/app/nutrition/profile', token, {
        biologicalSex: 'male', birthDay, heightCm: 180, activity: 'sedentary',
      })).status).toBe(200);

      // The export now includes the settings and the measurements (008/AC-015.6).
      const exported = await call('GET', '/v1/app/nutrition/export', token);
      const exportedBody = await exported.json() as {
        settings: { goal: string } | null;
        measurements: { localDay: string; manualBodyFatPercent: number | null }[];
      };
      expect(exportedBody.settings?.goal).toBe('maintain');
      expect(exportedBody.measurements).toHaveLength(1);
      expect(exportedBody.measurements[0]?.manualBodyFatPercent).toBe(18);
    } finally {
      await stopRig(rig);
    }
  }, 120_000);

  it('follows a nutrition day: target, meals, copy, water, and shelf (014)', async () => {
    const rig = await startRig();
    const call = callerOf(rig.base);
    const day = today();
    const back = (days: number): string => (
      new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10)
    );
    try {
      const token = await member(call, rig.sent, 'dia@example.com');
      const other = await member(call, rig.sent, 'outra@example.com');
      const rice = await seedFood(rig.database);
      const root = '/v1/app/nutrition';
      const read = async (path: string, as = token) => {
        const answer = await call('GET', `${root}/${path}`, as);
        expect(answer.status, path).toBe(200);
        return await answer.json() as Record<string, any>;
      };
      const send = async (method: string, path: string, body: unknown, status: number) => {
        const answer = await call(method, `${root}/${path}`, token, body);
        expect(answer.status, `${method} ${path}`).toBe(status);
        return status === 204 ? {} : await answer.json() as Record<string, any>;
      };

      // Without the inputs the day names what is missing and invents no target.
      const empty = await read('day');
      expect(empty).toMatchObject({
        localDay: day,
        today: day,
        entries: [],
        target: null,
        left: null,
        weight: null,
        water: { totalMl: 0, goalMl: null, lastId: null },
      });
      expect(empty.missing).toContain('weight');
      expect(empty.week).toHaveLength(7);

      await send('PUT', 'profile', {
        biologicalSex: 'male', birthDay: '1996-01-15', heightCm: 180, activity: 'sedentary',
      }, 200);
      await new PostgresWeightStore(rig.database).upsert(accountId(token), back(3), 80, new Date());
      const ready = await read('day');
      expect(ready.missing).toEqual([]);
      expect(ready.weight).toEqual({ weightKg: 80, localDay: back(3), source: 'training' });
      expect(ready.target.effectiveDay).toBe(day);
      expect(ready.left).toMatchObject({ calories: ready.target.calories });
      // The target starts today; an earlier day has none (014/FR-006).
      expect((await read(`day?day=${back(1)}`)).target).toBeNull();

      const barra = await send('POST', 'own-foods', {
        name: 'Barra',
        brand: null,
        portionGrams: 40,
        values: {
          calories: 160,
          protein: 12,
          carbohydrate: 16,
          fat: 6,
          fiber: 4,
          sodium: 100,
          calcium: null,
        },
      }, 201);
      expect(barra.per100).toMatchObject({ calories: 400, fiber: 10, sodium: 250 });

      // Two foods at yesterday's lunch, together.
      const lunch = {
        localDay: back(1),
        mealSlot: 'lunch',
        eatenAt: '12:30',
        items: [
          {
            foodId: rice, ownFoodId: null, quantity: 150, unit: 'g',
          },
          {
            foodId: null, ownFoodId: barra.ownFoodId, quantity: 1, unit: 'unit',
          },
        ],
      };
      expect((await send('POST', 'diary/meals', lunch, 201)).entries).toHaveLength(2);
      const yesterday = await read(`day?day=${back(1)}`);
      expect(yesterday.consumed.calories).toBe(355);
      expect(yesterday.nutrients).toContainEqual({
        key: 'fiber', unit: 'g', total: 4, known: 1, foods: 2,
      });
      // One wrong item keeps the whole meal out.
      const broken = {
        ...lunch, items: [lunch.items[0], { ...lunch.items[1], ownFoodId: MISSING_ID }],
      };
      expect(await send('POST', 'diary/meals', broken, 404)).toMatchObject({ fields: ['items.1'] });
      await rig.database.query('UPDATE foods SET serving_marked_default = true');
      const unmeasured = { ...lunch, items: [{ ...lunch.items[0], unit: 'scoop' }] };
      expect((await send('POST', 'diary/meals', unmeasured, 400)).fields).toContain('items.0');
      expect((await read(`day?day=${back(1)}`)).entries).toHaveLength(2);

      // Repeating yesterday's lunch today.
      expect((await read('day')).previous).toEqual({ lunch: back(1) });
      const copied = { fromDay: back(1), toDay: day, mealSlot: 'lunch' };
      const copy = await send('POST', 'diary/copies', copied, 201);
      expect(copy).toMatchObject({ logged: 2, skipped: [] });
      const now = await read('day');
      expect([...copy.ids].sort()).toEqual(now.entries.map(({ id }: { id: string }) => id).sort());
      expect(now.consumed.calories).toBe(355);
      expect(now.left.calories).toBe(now.target.calories - 355);
      expect(now.week.find((one: { localDay: string }) => one.localDay === day)).toEqual({
        localDay: day, calories: 355, targetCalories: now.target.calories,
      });
      expect(await send('POST', 'diary/copies', { ...copied, mealSlot: 'supper' }, 400))
        .toMatchObject({ fields: ['nothing-to-copy'] });

      // No route writes to a day that has not come.
      const tomorrow = back(-1);
      expect((await call('GET', `${root}/day?day=${tomorrow}`, token)).status).toBe(400);
      expect((await call('GET', `${root}/day?day=ontem`, token)).status).toBe(400);
      await send('POST', 'diary/meals', { ...lunch, localDay: tomorrow }, 400);
      await send('POST', 'diary/copies', { ...copied, toDay: tomorrow }, 400);
      await send('POST', 'water', { localDay: tomorrow, millilitres: 250 }, 400);

      // Moving an entry to another meal keeps its portion.
      const moved = await send('PATCH', `diary/${now.entries[0].id}`, {
        mealSlot: 'dinner', eatenAt: null,
      }, 200);
      expect(moved).toMatchObject({ mealSlot: 'dinner', eatenAt: null, grams: 150 });

      // Water and its goal.
      await send('PUT', 'goals', { waterMl: 2500 }, 204);
      const drunk = await send('POST', 'water', { localDay: day, millilitres: 250 }, 201);
      const { water } = await read('day');
      expect(water.lastId).toBe(drunk.id);
      expect(water).toMatchObject({ totalMl: 250, goalMl: 2500 });
      expect((await call('DELETE', `${root}/water/${water.lastId}`, other)).status).toBe(404);
      expect(await send('DELETE', `water/${water.lastId}`, undefined, 200))
        .toEqual({ millilitres: 250 });
      await send('DELETE', 'water/nope', undefined, 404);
      expect((await read('day')).water.totalMl).toBe(0);

      // The shelf: recent, favorites, saved meals, own foods.
      const ref = { foodId: rice, ownFoodId: null };
      const ownRef = { foodId: null, ownFoodId: barra.ownFoodId };
      await send('PUT', 'favorites', { ...ref, favorite: true }, 204);
      await send('PUT', 'favorites', { ...ownRef, favorite: true }, 204);
      await send('PUT', 'favorites', { foodId: MISSING_ID, ownFoodId: null, favorite: true }, 404);
      await send('PUT', 'favorites', { foodId: null, ownFoodId: MISSING_ID, favorite: true }, 404);
      const saved = await send('POST', 'saved-meals', {
        name: 'Almoço de sempre',
        yieldPortions: null,
        items: [{ ...ref, grams: 150 }, { ...ownRef, grams: 40 }],
      }, 201);
      await send('POST', 'saved-meals', {
        name: 'Nada',
        yieldPortions: null,
        items: [{ foodId: MISSING_ID, ownFoodId: null, grams: 1 }],
      }, 404);

      // A recipe, a food to avoid, and the member's own measure (014/FR-045 to FR-047).
      const recipe = { name: 'Marmita', yieldPortions: 4, items: [{ ...ref, grams: 600 }] };
      await send('PUT', `saved-meals/${MISSING_ID}`, recipe, 404);
      await send('PUT', 'saved-meals/nope', recipe, 404);
      const pot = await send('POST', 'saved-meals', recipe, 201);
      await send('PUT', `saved-meals/${pot.id}`, { ...recipe, yieldPortions: 5 }, 200);
      expect((await read('shelf')).savedMeals).toContainEqual(expect.objectContaining({
        id: pot.id, yieldPortions: 5,
      }));
      await send('DELETE', `saved-meals/${pot.id}`, undefined, 200);
      await send('PUT', 'avoided', { ...ref, avoided: true }, 204);
      await send('PUT', 'avoided', { foodId: MISSING_ID, ownFoodId: null, avoided: true }, 404);
      const pan = await send('POST', 'measures', { ...ref, label: 'pote', grams: 180 }, 201);
      const extra = await send('POST', 'measures', { ...ref, label: 'colher', grams: 25 }, 201);
      await send('POST', 'measures', {
        foodId: MISSING_ID, ownFoodId: null, label: 'pote', grams: 180,
      }, 404);
      expect((await call('DELETE', `${root}/measures/${pan.id}`, other)).status).toBe(404);
      await send('DELETE', `measures/${extra.id}`, undefined, 204);
      const shelf = await read('shelf');
      expect(shelf.recent.map((one: { grams: number }) => one.grams).sort()).toEqual([150, 40]);
      expect(shelf.favorites).toHaveLength(2);
      expect(shelf.savedMeals[0]).toMatchObject({
        id: saved.id, items: [{ foodName: 'Arroz branco', grams: 150 }, { foodName: 'Barra' }],
      });
      expect(shelf.ownFoods[0]).toMatchObject({ name: 'Barra', serving: { unit: 'unit', grams: 40 } });
      expect((await read('shelf', other))).toEqual({
        recent: [],
        favorites: [],
        avoided: [],
        savedMeals: [],
        ownFoods: [],
        measures: [],
        // 029/FR-008: with no birth date and no sex there is no daily amount to compare with.
        reference: { amounts: {}, missing: ['biologicalSex', 'dateOfBirth'] },
      });

      // Editing an own food changes the next entry, never a logged one.
      const label = {
        name: 'Barra',
        brand: 'Marca',
        portionGrams: 50,
        values: {
          calories: 100,
          protein: 5,
          carbohydrate: 10,
          fat: 4,
          fiber: null,
          sodium: null,
          calcium: null,
        },
      };
      await send('PUT', `own-foods/${barra.ownFoodId}`, label, 200);
      await send('PUT', `own-foods/${MISSING_ID}`, label, 404);
      // The code is checked, kept when absent, and moved only when asked (021/FR-001, FR-003).
      const code = '036000291452';
      expect(await send('PUT', `own-foods/${barra.ownFoodId}`, { ...label, barcode: '036000291453' }, 400))
        .toMatchObject({ fields: ['barcode-invalid'] });
      expect((await send('PUT', `own-foods/${barra.ownFoodId}`, { ...label, barcode: code }, 200)).label.barcode)
        .toBe('0036000291452');
      expect((await send('PUT', `own-foods/${barra.ownFoodId}`, label, 200)).label.barcode)
        .toBe('0036000291452');
      // An undo brings the day of the label back, and no label is from a later day.
      const { savedAt } = barra.label;
      expect((await send('PUT', `own-foods/${barra.ownFoodId}`, { ...label, savedAt }, 200)).label.savedAt)
        .toBe(savedAt);
      expect((await send('PUT', `own-foods/${barra.ownFoodId}`, { ...label, savedAt: '2999-01-01T00:00:00.000Z' }, 200)).label.savedAt)
        .not.toStartWith('2999');
      expect(await send('POST', 'own-foods', { ...label, barcode: code }, 409))
        .toMatchObject({ code: 'barcode_taken' });
      const recoded = await send('POST', 'own-foods', { ...label, barcode: code, moveBarcode: true }, 201);
      expect(recoded.label.barcode).toBe('0036000291452');
      expect((await read('export')).ownFoods.map((one: { id: string; barcode: string | null }) => (
        [one.id === recoded.ownFoodId, one.barcode]
      )).sort()).toEqual([[false, null], [true, '0036000291452']]);
      expect((await send('PUT', `own-foods/${recoded.ownFoodId}`, { ...label, barcode: null }, 200)).label.barcode)
        .toBeNull();
      await send('DELETE', `own-foods/${recoded.ownFoodId}`, undefined, 204);
      await send('PUT', 'own-foods/nope', label, 404);
      expect(await send('POST', 'own-foods', { ...label, portionGrams: 10 }, 400))
        .toMatchObject({ fields: ['macros-over-portion'] });
      expect((await read(`day?day=${back(1)}`)).consumed.calories).toBe(355);

      // The export holds it all; then a retired food is skipped by name on a copy.
      const exported = await read('export');
      expect(exported).toMatchObject({
        waterGoalMl: 2500, ownFoods: [{ name: 'Barra' }], savedMeals: [{ name: 'Almoço de sempre' }],
      });
      expect(exported.favorites).toHaveLength(2);
      expect(exported.avoided).toEqual([ref]);
      expect(exported.measures).toMatchObject([{ id: pan.id, label: 'pote', grams: 180 }]);
      expect(exported.targets).toHaveLength(1);
      await rig.database.query('UPDATE foods SET retired = true');
      const shrunk = await read('shelf');
      expect(shrunk.favorites).toHaveLength(1);
      expect(shrunk.recent).toHaveLength(1);
      expect(shrunk.savedMeals[0].items[0]).toMatchObject({ foodName: 'Arroz branco', food: null });
      expect(await send('POST', 'diary/copies', { ...copied, mealSlot: null }, 201))
        .toMatchObject({ logged: 1, skipped: ['Arroz branco'] });
      await send('DELETE', `own-foods/${barra.ownFoodId}`, undefined, 204);
      expect(await send('POST', 'diary/copies', copied, 201))
        .toEqual({ logged: 0, ids: [], skipped: ['Arroz branco', 'Barra'] });
      // The history keeps the names of foods that are gone (014/FR-004).
      const kept = (await read(`day?day=${back(1)}`)).entries as { foodName: string }[];
      expect(kept.map((one) => one.foodName)).toEqual(['Arroz branco', 'Barra']);
      await send('DELETE', `saved-meals/${saved.id}`, undefined, 200);

      // A preview answers the new target and stores nothing (014/AC-040.2).
      const before = await read('target');
      const tried = await send('POST', 'target/preview', { goal: 'lose-fat', fatShare: 0.3 }, 200);
      expect(tried.settings).toMatchObject({ goal: 'lose-fat', fatShare: 0.3 });
      expect(tried.target.dayCalories).toBeLessThan(before.target.dayCalories);
      expect(await read('target')).toEqual(before);

      // The assessment belongs to the account that wrote it (014/AC-040.1, AC-048.1).
      const blank = {
        history: '', allergies: '', restrictions: '', routine: '', reason: '',
      };
      expect(await read('assessment')).toEqual({ ...blank, updatedOn: null });
      const answers = { ...blank, allergies: 'Amendoim' };
      await send('PUT', 'assessment', answers, 200);
      expect(await read('assessment')).toEqual({ ...answers, updatedOn: back(0) });
      expect(await read('assessment', other)).toEqual({ ...blank, updatedOn: null });
      expect((await read('export')).assessment).toEqual({ ...answers, updatedOn: back(0) });

      // A new goal changes today and not the days before (014/FR-006).
      await rig.database.query(
        `UPDATE recorded_targets SET effective_day = '${back(1)}'`,
      );
      await send('PUT', 'settings', { goal: 'lose-fat' }, 200);
      expect((await read(`day?day=${back(1)}`)).target.calories).toBe(ready.target.calories);
      expect((await read('day')).target.calories).toBeLessThan(ready.target.calories);

      await send('DELETE', 'data', undefined, 204);
      const gone = await read('export');
      expect(gone).toMatchObject({
        diary: [],
        ownFoods: [],
        favorites: [],
        avoided: [],
        measures: [],
        savedMeals: [],
        water: [],
        waterGoalMl: null,
        assessment: null,
        targets: [],
      });
    } finally {
      await stopRig(rig);
    }
  }, 120_000);

  it('follows a range: means, weights, nutrients, marks, and expenditure (014)', async () => {
    const rig = await startRig();
    const call = callerOf(rig.base);
    const back = (days: number): string => (
      new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10)
    );
    const root = '/v1/app/nutrition';
    try {
      const token = await member(call, rig.sent, 'evolui@example.com');
      const other = await member(call, rig.sent, 'alheia@example.com');
      const rice = await seedFood(rig.database);
      const read = async (path: string, as = token) => {
        const answer = await call('GET', `${root}/${path}`, as);
        expect(answer.status, path).toBe(200);
        return await answer.json() as Record<string, any>;
      };
      const send = async (method: string, path: string, body: unknown, status: number) => {
        const answer = await call(method, `${root}/${path}`, token, body);
        expect(answer.status, `${method} ${path}`).toBe(status);
        return status === 204 ? {} : await answer.json() as Record<string, any>;
      };

      // An account with nothing has gaps and no number made up.
      const empty = await read('evolution');
      expect(empty.summary).toMatchObject({
        from: back(29),
        to: back(0),
        totalDays: 30,
        weight: null,
        waistCm: null,
        intake: { days: 0, mean: null },
        adherence: { compared: 0, inside: 0 },
      });
      expect(empty).toMatchObject({
        previous: null,
        nutrients: [],
        weights: [],
        marks: [],
        weightGoal: null,
        referenceMissing: ['biologicalSex', 'dateOfBirth'],
        expenditure: { kcal: null, missingDays: 14, missingWeightDays: 14 },
      });
      expect(empty.days.every((one: { intake: unknown }) => one.intake === null)).toBe(true);

      const ranges = ['days=8', 'days=x', `from=${back(0)}&to=${back(1)}`, `from=${back(1)}&to=${back(-1)}`,
        `from=${back(365)}&to=${back(0)}`, 'from=ontem&to=hoje'];
      await ranges.reduce(async (previous, query) => {
        await previous;
        expect((await call('GET', `${root}/evolution?${query}`, token)).status, query).toBe(400);
      }, Promise.resolve());
      expect((await read(`evolution?from=${back(364)}&to=${back(0)}`)).days).toHaveLength(365);

      // Fourteen ended days with a record over 20, and today. The weight goes down a kilogram.
      await send('PUT', 'profile', {
        biologicalSex: 'male', birthDay: '1996-01-15', heightCm: 180, activity: 'sedentary',
      }, 200);
      const weights = new PostgresWeightStore(rig.database);
      await weights.upsert(accountId(token), back(19), 81, new Date());
      await weights.upsert(accountId(token), back(0), 80, new Date());
      const { target } = await read('day');
      await rig.database.query(`UPDATE recorded_targets SET effective_day = '${back(10)}'`);
      const logged = [19, 18, 17, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 0];
      await logged.reduce(async (previous, days) => {
        await previous;
        await send('POST', 'diary/meals', {
          localDay: back(days),
          mealSlot: days === 0 ? 'dinner' : 'lunch',
          eatenAt: null,
          items: [{
            foodId: rice, ownFoodId: null, quantity: 1000, unit: 'g',
          }],
        }, 201);
      }, Promise.resolve());
      await send('POST', 'water', { localDay: back(1), millilitres: 400 }, 201);
      await send('POST', 'water', { localDay: back(1), millilitres: 600 }, 201);
      await send('PUT', 'measurements', { values: { waistCm: 90 } }, 200);
      await new PostgresMeasurementStore(rig.database).save(accountId(token), back(9), {
        values: { waistCm: 92, neckCm: 40 }, manualBodyFatPercent: 20,
      });

      const view = await read('evolution?days=30&compare=1');
      const energy = view.days.at(-1).intake.calories;
      // Today is still open, so no mean counts it and it is not compared (029/AC-052.1).
      expect(view.summary.intake).toMatchObject({
        days: 14, mean: { calories: energy }, waterDays: 1, waterMl: 1000,
      });
      expect(view.summary.adherence.compared).toBe(5);
      // The catalog mixes two units of vitamin A, so the range does not add it up.
      expect(view.nutrients.some((one: { key: string }) => one.key === 'vitaminA')).toBe(false);
      expect(view.summary.weight).toMatchObject({ changeKg: -1, spanDays: 19 });
      expect(view.previous).toMatchObject({ from: back(59), to: back(30), intake: { days: 0 } });
      expect(view.days.at(-2)).toMatchObject({ intake: null, waterMl: 1000 });
      expect(view.days.at(-20).target).toBeNull();
      expect(view.days.at(-1).target.calories).toBe(target.calories);
      expect(view.expenditure.kcal).toBe(Math.round(energy + 7700 / 19));
      expect(view.meals).toContainEqual({ mealSlot: 'lunch', days: 14, calories: energy });
      expect(view.weekdays).toHaveLength(7);
      expect(view.weights.map((one: { mean7: number }) => one.mean7)).toEqual([81, 80]);
      expect(view.variety).toEqual({
        entries: 14, foods: 1, groups: [{ category: 'Grãos', entries: 14 }],
      });
      expect(view.referenceMissing).toEqual([]);
      const iron = view.nutrients.find((one: { key: string }) => one.key === 'iron');
      expect(iron).toMatchObject({ foods: 14, reference: { amount: 8, kind: 'rda' } });
      expect(view.nutrients.some((one: { key: string }) => one.key === 'fiber')).toBe(false);
      const [older] = view.measurements;
      expect(older).toMatchObject({ localDay: back(9), values: { waistCm: 92 } });
      expect(older.bodyFat.map((one: { formula: string }) => one.formula)).toContain('us-navy');

      // Marks: the target, the weight goal from the day it was set, and the member's own.
      await send('PUT', 'goals', { weightKg: 80, waterMl: 2000 }, 204);
      const note = await send('POST', 'marks', { localDay: back(2), text: 'Viagem' }, 201);
      await send('POST', 'marks', { localDay: back(-1), text: 'Amanhã' }, 400);
      await send('POST', 'marks', { localDay: back(1), text: ' ' }, 400);
      await send('POST', 'marks', { localDay: back(1), text: 'a'.repeat(201) }, 400);
      const marked = await read('evolution?days=30');
      expect(marked.weightGoal).toEqual({ weightKg: 80, setOn: back(0) });
      expect(marked.marks).toEqual([
        {
          kind: 'target', localDay: back(10), calories: target.calories, previousCalories: null,
        },
        {
          kind: 'note', localDay: back(2), id: note.id, text: 'Viagem',
        },
        { kind: 'weight-goal', localDay: back(0), weightKg: 80 },
      ]);
      const [[stored]] = await rig.database.query('SELECT text_sealed FROM timeline_marks') as [
        { text_sealed: string }[], unknown,
      ];
      expect(stored!.text_sealed).not.toContain('Viagem');

      // Nothing crosses accounts.
      const theirs = await read('evolution?days=30', other);
      expect(theirs).toMatchObject({ marks: [], weights: [], variety: { entries: 0 } });
      expect((await call('DELETE', `${root}/marks/${note.id}`, other)).status).toBe(404);

      expect(await read('export')).toMatchObject({
        marks: [{ text: 'Viagem' }], weightGoal: { weightKg: 80 },
      });
      await send('DELETE', `marks/${note.id}`, undefined, 204);
      await send('DELETE', 'marks/nope', undefined, 404);
      await send('PUT', 'goals', { weightKg: null }, 204);
      const cleared = await read('evolution?days=30');
      expect(cleared.weightGoal).toBeNull();
      expect(cleared.marks).toHaveLength(1);
      // Clearing the weight goal leaves the water goal.
      expect((await read('day')).water.goalMl).toBe(2000);

      await send('POST', 'marks', { localDay: back(2), text: 'Outra' }, 201);
      await send('DELETE', 'data', undefined, 204);
      expect(await read('export')).toMatchObject({ marks: [], weightGoal: null });
    } finally {
      await stopRig(rig);
    }
  }, 120_000);

  it('records how each day went and the reminders (014/FR-060 to FR-062)', async () => {
    const rig = await startRig();
    const call = callerOf(rig.base);
    const back = (days: number): string => (
      new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10)
    );
    try {
      const token = await member(call, rig.sent, 'rotina@example.com');
      const root = '/v1/app/nutrition';
      const read = async (path: string) => (
        (await call('GET', `${root}/${path}`, token)).json() as Promise<Record<string, any>>
      );
      const put = async (path: string, body: unknown) => {
        const answer = await call('PUT', `${root}/${path}`, token, body);
        return { status: answer.status, body: answer.status === 204 ? null : await answer.json() };
      };
      const blank = {
        hunger: null, energy: null, digestion: null, sleepHours: null, note: '',
      };
      const day = {
        ...blank, localDay: back(1), hunger: 4, sleepHours: 7.5, note: ' Dormi tarde ',
      };
      expect((await put('check-ins', day)).status).toBe(204);
      const kept = { ...day, note: 'Dormi tarde' };
      expect((await read(`day?day=${back(1)}`)).checkIn).toEqual(kept);
      expect((await read('day')).checkIn).toBeNull();
      expect((await read('evolution?days=7')).checkIns).toEqual([kept]);
      expect(await put('check-ins', { ...day, localDay: back(-1) })).toEqual({
        status: 400, body: { code: 'refused', fields: ['day-invalid'] },
      });
      expect(await put('check-ins', { ...day, hunger: 6, sleepHours: 7.2 })).toEqual({
        status: 400, body: { code: 'validation_failed', fields: ['hunger', 'sleepHours'] },
      });

      const initial = await read('reminders');
      expect(initial).toMatchObject({ meals: { enabled: false }, water: { enabled: false } });
      const none = Object.fromEntries(Object.keys(initial.meals.times).map((slot) => [slot, null]));
      expect((await put('reminders', { ...initial, meals: { enabled: true, times: none } })).body)
        .toEqual({ code: 'validation_failed', fields: ['meals.times'] });
      expect((await put('reminders', { ...initial, water: { ...initial.water, end: '08:00' } })).body)
        .toEqual({ code: 'validation_failed', fields: ['water.end'] });
      const chosen = { ...initial, water: { ...initial.water, enabled: true, everyMinutes: 60 } };
      expect(await put('reminders', chosen)).toEqual({ status: 200, body: chosen });
      expect(await read('reminders')).toEqual(chosen);
      expect(await read('export')).toMatchObject({ checkIns: [kept], reminders: chosen });

      // Emptying every answer leaves no record of the day (014/AC-060.3).
      expect((await put('check-ins', { ...blank, localDay: back(1) })).status).toBe(204);
      expect((await read(`day?day=${back(1)}`)).checkIn).toBeNull();
      await put('check-ins', day);
      expect((await call('DELETE', `${root}/data`, token)).status).toBe(204);
      expect(await read('export')).toMatchObject({ checkIns: [], reminders: null });
      expect((await call('GET', `${root}/reminders`, 'nope')).status).toBe(401);
    } finally {
      await stopRig(rig);
    }
  }, 120_000);

  it('plans a week, adjusts it, closes its meals, and lists the shopping (014)', async () => {
    const rig = await startRig();
    const call = callerOf(rig.base);
    const back = (days: number): string => (
      new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10)
    );
    const root = '/v1/app/nutrition';
    try {
      const token = await member(call, rig.sent, 'plano@example.com');
      const other = await member(call, rig.sent, 'vizinha@example.com');
      const rice = await seedFood(rig.database);
      const beans = await seedFood(rig.database);
      await rig.database.query(
        `UPDATE foods SET name_pt = 'Feijão' WHERE id = '${beans}'`,
      );
      const read = async (path: string, as = token) => {
        const answer = await call('GET', `${root}/${path}`, as);
        expect(answer.status, path).toBe(200);
        return await answer.json() as Record<string, any>;
      };
      const send = async (
        method: string,
        path: string,
        body: unknown,
        status = 204,
        as = token,
      ) => {
        const answer = await call(method, `${root}/${path}`, as, body);
        expect(answer.status, `${method} ${path}`).toBe(status);
        return status === 204 ? {} : await answer.json() as Record<string, any>;
      };
      const food = (foodId: string, grams: number) => ({ foodId, ownFoodId: null, grams });
      const tomorrow = back(-1);
      const dayOf = async (localDay: string, as = token) => (
        (await read(`plan?day=${localDay}`, as)).days
          .find((one: { localDay: string }) => one.localDay === localDay)
      );
      const lunch = {
        localDay: tomorrow, mealSlot: 'lunch', items: [food(rice, 100), food(beans, 200)],
      };

      const empty = await read('plan');
      expect(empty).toMatchObject({
        today: back(0), adherence: { planned: 0, eaten: 0, days: 30 }, shopping: [],
      });
      expect(empty.days).toHaveLength(7);
      expect(empty.days[0]).toMatchObject({ meals: [], target: null });

      // Planning, and what cannot be planned (AC-041.1, AC-041.3).
      await send('PUT', 'plan/meals', lunch, 200);
      const planned = await dayOf(tomorrow);
      expect(planned.planned.calories).toBe(390);
      expect(planned.meals).toMatchObject([{
        mealSlot: 'lunch',
        outcome: null,
        calories: 390,
        items: [{ foodName: 'Arroz branco', grams: 100 }, { foodName: 'Feijão', grams: 200 }],
      }]);
      // An undo that finds another plan writes nothing (029/AC-005.4).
      const held = planned.meals[0].items.map(({ id, grams }: { id: string; grams: number }) => (
        { id, grams }
      ));
      const stale = [{ ...held[0], grams: 99 }, held[1]];
      expect((await send('PUT', 'plan/meals', { ...lunch, items: [], expected: stale }, 400)).fields)
        .toEqual(['plan-changed']);
      expect((await send('PUT', 'plan/portions', {
        localDay: tomorrow, portions: held, expected: stale,
      }, 400)).fields).toEqual(['plan-changed']);
      expect((await send('PUT', 'plan/portions', {
        localDay: tomorrow,
        portions: [{ id: MISSING_ID, grams: 5 }],
        expected: [{ id: MISSING_ID, grams: 6 }],
      }, 400)).fields).toEqual(['plan-changed']);
      await send('PUT', 'plan/portions', { localDay: tomorrow, portions: held, expected: held });
      expect((await dayOf(tomorrow)).meals).toEqual(planned.meals);
      const yesterday = await send('PUT', 'plan/meals', { ...lunch, localDay: back(1) }, 400);
      expect(yesterday.fields).toEqual(['day-closed']);
      expect((await send('PUT', 'plan/meals', { ...lunch, localDay: '2026-02-30' }, 400)).fields)
        .toEqual(['day-invalid']);
      expect((await send('PUT', 'plan/meals', {
        ...lunch, items: [food(rice, 1), food(MISSING_ID, 1)],
      }, 404)).fields).toEqual(['items.1']);
      expect((await call('GET', `${root}/plan?day=ontem`, token)).status).toBe(400);
      expect((await dayOf(tomorrow, other)).meals).toEqual([]);

      // Copying replaces the whole day; an empty source erases nothing (AC-041.2).
      const pairs = (from: string, ...to: string[]) => (
        { pairs: to.map((toDay) => ({ fromDay: from, toDay })) }
      );
      await send('PUT', 'plan/meals', { ...lunch, localDay: back(-2), mealSlot: 'supper' }, 200);
      const { copied } = await send('POST', 'plan/copies', pairs(tomorrow, back(-2), back(-3)), 200);
      // Only what the copy changed comes back, with what was there (029/AC-005.4).
      expect(copied).toMatchObject([
        { localDay: back(-2), mealSlot: 'lunch', before: { items: [], dish: null } },
        {
          localDay: back(-2),
          mealSlot: 'supper',
          items: [],
          before: { items: [{ foodId: rice, grams: 100 }, { foodId: beans, grams: 200 }] },
        },
        { localDay: back(-3), mealSlot: 'lunch', before: { items: [] } },
      ]);
      const givenBack = {
        meals: copied.map((one: Record<string, any>) => ({
          localDay: one.localDay,
          mealSlot: one.mealSlot,
          items: one.before.items,
          expected: one.items,
        })),
      };
      const changed = givenBack.meals.map((one: Record<string, any>, index: number) => (
        index < 2 ? one : { ...one, expected: [] }
      ));
      expect((await send('PUT', 'plan/copies', { meals: changed }, 400)).fields)
        .toEqual(['plan-changed']);
      expect((await dayOf(back(-2))).meals).toMatchObject([{ mealSlot: 'lunch' }]);
      await send('PUT', 'plan/copies', { meals: [givenBack.meals[0], givenBack.meals[0]] }, 400);
      await send('PUT', 'plan/copies', givenBack);
      expect((await dayOf(back(-2))).meals).toMatchObject([{ mealSlot: 'supper' }]);
      expect((await dayOf(back(-3))).meals).toEqual([]);
      await send('POST', 'plan/copies', pairs(tomorrow, back(-2), back(-3)), 200);
      expect((await dayOf(back(-2))).meals.map((one: { mealSlot: string }) => one.mealSlot))
        .toEqual(['lunch']);
      expect((await dayOf(back(-3))).planned.calories).toBe(390);
      expect((await send('POST', 'plan/copies', pairs(back(-9), tomorrow), 400)).fields)
        .toEqual(['nothing-to-copy']);
      expect((await send('POST', 'plan/copies', pairs(tomorrow, back(1)), 400)).fields)
        .toEqual(['day-closed']);
      expect((await send('POST', 'plan/copies', pairs('2026-02-30', tomorrow), 400)).fields)
        .toEqual(['day-invalid']);
      await send('POST', 'plan/copies', {
        pairs: [{ fromDay: back(-9), toDay: tomorrow }, { fromDay: back(-2), toDay: back(-4) }],
      }, 200);
      expect((await dayOf(tomorrow)).planned.calories).toBe(390);

      // Adjusting needs a target, writes nothing, and keeps the bounds (AC-042.1).
      const [first, second] = planned.meals[0].items as { id: string }[];
      const adjust = { localDay: tomorrow, ids: [first!.id] };
      expect((await send('POST', 'plan/adjustments', adjust, 400)).fields).toEqual(['target-missing']);
      await send('PUT', 'profile', {
        biologicalSex: 'male', birthDay: '1996-01-15', heightCm: 180, activity: 'sedentary',
      }, 200);
      await new PostgresWeightStore(rig.database).upsert(accountId(token), back(3), 80, new Date());
      expect((await read(`plan?day=${tomorrow}`)).days.at(-1).target.calories).toBeGreaterThan(1000);
      const answer = await send('POST', 'plan/adjustments', adjust, 200);
      expect(answer.portions).toEqual([{ id: first!.id, grams: 200 }]);
      expect(answer.planned.calories).toBe(520);
      expect((await dayOf(tomorrow)).planned.calories).toBe(390);
      await send('PUT', 'plan/portions', { localDay: tomorrow, portions: answer.portions });
      expect((await dayOf(tomorrow)).planned.calories).toBe(520);
      const stranger = { localDay: tomorrow, portions: [{ id: second!.id, grams: 5 }] };
      await send('PUT', 'plan/portions', stranger, 404, other);
      await send('PUT', 'plan/portions', { ...stranger, localDay: back(1) }, 400);
      await send('POST', 'plan/adjustments', { ...adjust, localDay: back(1) }, 400);
      await send('POST', 'plan/adjustments', { ...adjust, ids: [MISSING_ID] }, 404);

      // Comi writes the diary once; undoing removes only those entries (AC-043.1).
      const now = { localDay: back(0), mealSlot: 'lunch' };
      await send('PUT', 'plan/meals', { ...lunch, ...now }, 200);
      await send('POST', 'diary/meals', {
        ...now,
        eatenAt: null,
        items: [{
          foodId: rice, ownFoodId: null, quantity: 10, unit: 'g',
        }],
      }, 201);
      const eaten = { ...now, outcome: 'eaten', eatenAt: '12:30' };
      // The plan the member saw is the one that goes to the diary (029/FR-012).
      const seen = (await dayOf(back(0))).meals[0].items
        .map(({ id, grams }: { id: string; grams: number }) => ({ id, grams }));
      expect((await send('POST', 'plan/outcomes', {
        ...eaten, expected: [{ ...seen[0], grams: 1 }, seen[1]],
      }, 400)).fields).toEqual(['plan-changed']);
      expect((await send('POST', 'plan/outcomes', {
        ...eaten, mealSlot: 'supper', expected: seen,
      }, 400)).fields).toEqual(['nothing-planned']);
      expect((await read('day')).entries).toHaveLength(1);
      await send('POST', 'plan/outcomes', { ...eaten, expected: seen });
      expect((await send('POST', 'plan/outcomes', eaten, 400)).fields).toEqual(['meal-closed']);
      const logged = await read('day');
      expect(logged.entries).toHaveLength(3);
      expect(logged.plan).toMatchObject([{ mealSlot: 'lunch', outcome: 'eaten' }]);
      expect((await send('PUT', 'plan/meals', { ...lunch, ...now }, 400)).fields)
        .toEqual(['meal-closed']);
      const closedItem = (await dayOf(back(0))).meals[0].items[0].id as string;
      expect((await send('PUT', 'plan/portions', {
        localDay: back(0), portions: [{ id: closedItem, grams: 5 }],
      }, 400)).fields).toEqual(['meal-closed']);
      await send('DELETE', `plan/outcomes/${back(0)}/lunch`, undefined, 404, other);
      await send('DELETE', `plan/outcomes/${back(0)}/lunch`, undefined);
      await send('DELETE', `plan/outcomes/${back(0)}/lunch`, undefined, 404);
      await send('DELETE', 'plan/outcomes/hoje/lunch', undefined, 404);
      await send('DELETE', `plan/outcomes/${back(0)}/brunch`, undefined, 404);
      expect(await read('day')).toMatchObject({ entries: [{ grams: 10 }], plan: [{ outcome: null }] });

      // Troquei logs the other food only (AC-043.2).
      await send('POST', 'plan/outcomes', {
        ...now,
        outcome: 'replaced',
        eatenAt: null,
        items: [{
          foodId: beans, ownFoodId: null, quantity: 80, unit: 'g',
        }],
      });
      const replaced = await read('day');
      expect(replaced.entries.map((one: { grams: number }) => one.grams)).toEqual([10, 80]);
      expect(replaced.plan[0].outcome).toBe('replaced');
      expect((await send('POST', 'plan/outcomes', { ...eaten, localDay: tomorrow }, 400)).fields)
        .toEqual(['day-invalid']);
      expect((await send('POST', 'plan/outcomes', { ...eaten, mealSlot: 'supper' }, 400)).fields)
        .toEqual(['nothing-planned']);

      // A day moved to the past counts; today does not yet (AC-043.3).
      await rig.database.query(
        `UPDATE plan_items SET local_day = '${back(2)}' WHERE local_day = '${back(-2)}'`,
      );
      await rig.database.query(
        `UPDATE plan_items SET local_day = '${back(3)}' WHERE local_day = '${back(-3)}'`,
      );
      await send('POST', 'plan/outcomes', { ...eaten, localDay: back(2) });
      expect((await read('plan')).adherence).toEqual({ planned: 2, eaten: 1, days: 30 });
      expect((await read('evolution?days=30')).summary.plan).toEqual({ planned: 2, eaten: 1 });

      // The list sums a food over the week and keeps its tick (AC-044.1).
      const monday = back(-14);
      await send('PUT', 'plan/meals', { ...lunch, localDay: monday }, 200);
      await send('PUT', 'plan/meals', { ...lunch, localDay: monday, mealSlot: 'dinner' }, 200);
      await send('PUT', 'plan/shopping', { localDay: monday, key: rice, ticked: true });
      await send('PUT', 'plan/shopping', { localDay: monday, key: rice, ticked: true });
      await send('PUT', 'plan/shopping', { localDay: '2026-02-30', key: rice, ticked: true }, 400);
      expect((await read(`plan?day=${monday}`)).shopping).toEqual([
        {
          key: rice, foodName: 'Arroz branco', category: 'Grãos', grams: 200, ticked: true,
        },
        {
          key: beans, foodName: 'Feijão', category: 'Grãos', grams: 400, ticked: false,
        },
      ]);

      // A food that left the catalog keeps its name and stops the meal from being logged.
      await rig.database.query(`UPDATE foods SET retired = true WHERE id = '${rice}'`);
      const gone = (await dayOf(monday)).meals[0].items[0];
      expect(gone).toMatchObject({ foodName: 'Arroz branco', food: null });
      expect((await send('POST', 'plan/outcomes', { ...eaten, localDay: back(3) }, 404)).fields)
        .toEqual(['items.0']);

      const exported = await read('export');
      expect(exported.plan.outcomes).toHaveLength(2);
      expect(exported.plan.shopping).toHaveLength(1);
      expect(exported.plan.items.length).toBeGreaterThan(8);
      await send('PUT', 'plan/shopping', { localDay: monday, key: rice, ticked: false });
      await send('PUT', 'plan/meals', { ...lunch, localDay: monday, items: [] }, 200);
      expect((await read(`plan?day=${monday}`)).shopping[0]).toMatchObject({
        grams: 100, ticked: false,
      });
      await send('DELETE', 'data', undefined);
      expect((await read('export')).plan).toEqual({
        items: [], outcomes: [], shopping: [], dishes: [],
      });
    } finally {
      await stopRig(rig);
    }
  }, 120_000);

  it('029/FR-030 orders the dishes by what is missing at home, for the member alone', async () => {
    const rig = await startRig();
    const call = callerOf(rig.base);
    const root = '/v1/app/nutrition';
    try {
      const token = await member(call, rig.sent, 'cozinha@example.com');
      const other = await member(call, rig.sent, 'vizinha@example.com');
      const rice = await seedFood(rig.database);
      const oil = '0a000000-0000-4000-8000-000000000001';
      await rig.database.query(
        `INSERT INTO foods (id, name_pt, category) VALUES ('${oil}', 'Azeite', 'Outros')`,
      );
      await rig.database.query(
        `INSERT INTO food_nutrients (food_id, nutrient, snapshot, working)
         VALUES ('${oil}', 'calories', 880, 880)`,
      );
      const [plain, dressed] = [
        'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
      ];
      await rig.database.query(
        `INSERT INTO catalog_recipes (id, slug, name, occasion, yield_portions, steps) VALUES
           ('${plain}', 'arroz', 'Arroz', 'meal', 1, '[{"text":"Cozinhe.","minutes":20}]'),
           ('${dressed}', 'arroz-com-azeite', 'Arroz com azeite', 'meal', 2, '["Regue."]')`,
      );
      await rig.database.query(
        `INSERT INTO catalog_recipe_items (recipe_id, position, food_id, food_name, grams) VALUES
           ('${plain}', 1, '${rice}', 'Arroz', 200),
           ('${dressed}', 1, '${rice}', 'Arroz', 300), ('${dressed}', 2, '${oil}', 'Azeite', 20)`,
      );
      const ask = async (
        method: string,
        path: string,
        status: number,
        body?: unknown,
        by = token,
      ) => {
        const answer = await call(method, `${root}/${path}`, by, body);
        expect(answer.status, `${method} ${path}`).toBe(status);
        return status === 204 ? {} : await answer.json() as Record<string, any>;
      };
      const ref = (foodId: string) => ({ foodId, ownFoodId: null });
      const order = async (by = token) => (await ask('GET', 'kitchen?limit=24', 200, undefined, by))
        .dishes.map((dish: { name: string; missing: number }) => [dish.name, dish.missing]);

      expect((await call('GET', `${root}/home-foods`, '')).status).toBe(401);
      expect(await ask('GET', 'home-foods', 200)).toMatchObject({
        foods: [],
        usual: [{ food: { foodId: rice }, dishes: 2 }, { food: { foodId: oil }, dishes: 1 }],
      });
      expect(await order()).toEqual([['Arroz', 1], ['Arroz com azeite', 2]]);
      await ask('PUT', 'home-foods', 204, { foods: [ref(oil), ref(oil)] });
      // One is missing in each, and the dish with a known time comes first.
      expect(await order()).toEqual([['Arroz', 1], ['Arroz com azeite', 1]]);
      await ask('PUT', 'home-foods', 204, { foods: [ref(rice), ref(oil)] });
      const page = await ask('GET', 'kitchen?limit=1', 200);
      expect(page).toMatchObject({
        total: 2, ready: 2, next: plain, dishes: [{ recipeId: plain, minutes: 20, missing: 0 }],
      });
      expect(await ask('GET', `kitchen?limit=1&after=${plain}`, 200)).toMatchObject({
        next: null,
        dishes: [{
          recipeId: dressed, minutes: null, foods: [{ grams: 150, atHome: true }, { grams: 10 }],
        }],
      });
      expect(await ask('GET', 'kitchen?limit=24&diet=vegana', 200))
        .toEqual({
          dishes: [], total: 0, ready: 0, next: null,
        });

      // What is refused writes nothing.
      expect((await ask('PUT', 'home-foods', 422, { foods: [ref(rice), ref(MISSING_ID)] })).fields)
        .toEqual(['foods']);
      await ask('PUT', 'home-foods', 400, { foods: [{ foodId: rice, ownFoodId: rice }] });
      expect((await ask('GET', 'kitchen?limit=99&diet=sopa', 422)).fields).toEqual(['diet', 'limit']);
      expect((await ask('GET', `kitchen?limit=24&after=${MISSING_ID}`, 422)).fields).toEqual(['after']);
      expect((await ask('GET', 'home-foods', 200)).foods).toHaveLength(2);

      // Another account has its own set, and the export and the deletion hold this one.
      expect((await ask('GET', 'home-foods', 200, undefined, other)).foods).toEqual([]);
      expect(await order(other)).toEqual([['Arroz', 1], ['Arroz com azeite', 2]]);
      expect((await ask('GET', 'export', 200)).homeFoods).toHaveLength(2);
      // An avoided food takes its dishes out, and a retired one leaves the shelf.
      await ask('PUT', 'avoided', 204, { ...ref(oil), avoided: true });
      expect(await order()).toEqual([['Arroz', 0]]);
      await rig.database.query(`UPDATE foods SET retired = true WHERE id = '${rice}'`);
      expect(await ask('GET', 'home-foods', 200)).toMatchObject({ foods: [{ foodId: oil }], usual: [] });
      await ask('DELETE', 'data', 204);
      expect((await ask('GET', 'export', 200)).homeFoods).toEqual([]);
    } finally {
      await stopRig(rig);
    }
  }, 120_000);

  it('029/FR-010 and 029/FR-023 suggest the next dish, fill the free meals, and undo', async () => {
    const rig = await startRig();
    const call = callerOf(rig.base);
    const day = (ahead: number): string => (
      new Date(Date.now() + ahead * 86_400_000).toISOString().slice(0, 10)
    );
    const root = '/v1/app/nutrition';
    try {
      const token = await member(call, rig.sent, 'proximo@example.com');
      const other = await member(call, rig.sent, 'outra@example.com');
      const rice = await seedFood(rig.database);
      const recipeId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
      await rig.database.query(
        `INSERT INTO catalog_recipes (id, slug, name, occasion, yield_portions, steps)
         VALUES ('${recipeId}', 'arroz-da-casa', 'Arroz da casa', 'meal', 2, '["Cozinhe."]')`,
      );
      await rig.database.query(
        `INSERT INTO catalog_recipe_items (recipe_id, position, food_id, food_name, grams)
         VALUES ('${recipeId}', 1, '${rice}', 'Arroz', 1000)`,
      );
      // A snack with a food that rounds to nothing at half its size is never offered.
      const pinch = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
      await rig.database.query(
        `INSERT INTO catalog_recipes (id, slug, name, occasion, yield_portions, steps)
         VALUES ('${pinch}', 'pitada', 'Pitada', 'snack', 2, '["Misture."]')`,
      );
      await rig.database.query(
        `INSERT INTO catalog_recipe_items (recipe_id, position, food_id, food_name, grams)
         VALUES ('${pinch}', 1, '${rice}', 'Arroz', 300), ('${pinch}', 2, '${rice}', 'Arroz', 0.001)`,
      );
      const send = async (method: string, path: string, status: number, body?: unknown) => {
        const answer = await call(method, `${root}/${path}`, token, body);
        expect(answer.status, `${method} ${path}`).toBe(status);
        return status === 204 ? {} : await answer.json() as Record<string, any>;
      };
      await rig.database.query(
        `INSERT INTO recorded_targets
           (account_id, effective_day, calories, protein_grams, carbohydrate_grams, fat_grams)
         VALUES ('${accountId(token)}', '${day(-2)}', 2000, 100, 250, 60)`,
      );

      // The morning snack of yesterday is logged, so lunch comes next. One portion has 650 kcal.
      const snack = {
        localDay: day(-1),
        mealSlot: 'morning-snack',
        eatenAt: null,
        items: [{
          foodId: rice, ownFoodId: null, quantity: 100, unit: 'g',
        }],
      };
      await send('POST', 'diary/meals', 201, snack);
      const next = await send('GET', `day/next?day=${day(-1)}`, 200);
      expect(next).toMatchObject({
        mealSlot: 'lunch', planned: false, left: { calories: 1870 }, dishes: [{ recipeId }],
      });
      // Lunch gets 0.3 of the 0.7 still open: 801 kcal, or 1.2 portions.
      expect(next.dishes[0]).toMatchObject({ name: 'Arroz da casa', scale: 1.2 });
      expect(next.dishes[0].foods).toMatchObject([{ grams: 500, food: { foodId: rice } }]);
      expect((await send('GET', `day/next?day=${day(1)}`, 422)).fields).toEqual(['day']);
      await send('POST', 'diary/meals', 201, { ...snack, mealSlot: 'supper' });
      expect(await send('GET', `day/next?day=${day(-1)}`, 200))
        .toMatchObject({ mealSlot: null, dishes: [] });

      // A week still to come: the planned lunch stays, and only main meals have a dish.
      const kept = {
        localDay: day(8), mealSlot: 'lunch', items: [{ foodId: rice, ownFoodId: null, grams: 70 }],
      };
      // The least size the database keeps is accepted, and one that rounds to nothing is not.
      const sized = (scale: number, grams = 70) => ({
        ...kept,
        items: [{ ...kept.items[0]!, grams }],
        dish: { recipeId, savedMealId: null, scale },
      });
      await send('PUT', 'plan/meals', 400, sized(0.0001));
      await send('PUT', 'plan/meals', 400, sized(1, 0.0001));
      await send('PUT', 'plan/meals', 200, sized(0.001, 0.001));
      await send('PUT', 'plan/meals', 200, kept);
      const filled = await send('POST', 'plan/fill', 200, { localDay: day(8) });
      expect(filled.filled).toHaveLength(13);
      expect(filled.unfilled).toHaveLength(28);
      const week = async () => (await send('GET', `plan?day=${day(8)}`, 200))
        .days as { localDay: string; meals: Record<string, any>[] }[];
      const lunch = async () => (await week()).find(({ localDay }) => localDay === day(8))!
        .meals.find(({ mealSlot }) => mealSlot === 'lunch');
      expect((await week()).flatMap(({ meals }) => meals)).toHaveLength(14);
      expect(await lunch()).toMatchObject({ dish: null, items: [{ grams: 70 }] });

      // The undo keeps what the member changed after the fill, and is private to the account.
      const changed = filled.filled[0] as { localDay: string; mealSlot: string };
      await send('PUT', 'plan/meals', 200, {
        localDay: changed.localDay, mealSlot: changed.mealSlot, items: kept.items,
      });
      const undo = `plan/fill/${filled.fillId}`;
      expect((await call('DELETE', `${root}/${undo}`, other)).status).toBe(404);
      expect(await send('DELETE', undo, 200)).toEqual({ cleared: 12 });
      expect((await week()).flatMap(({ meals }) => meals)).toHaveLength(2);
      await send('DELETE', undo, 404);
      await send('DELETE', 'plan/fill/nope', 404);
      expect((await send('POST', 'plan/fill', 409, { localDay: day(-14) })).fields)
        .toEqual(['nothing-free']);
    } finally {
      await stopRig(rig);
    }
  }, 60_000);

  it('answers 401 to anonymous calls and 400 to bad bodies on every member route', async () => {
    const rig = await startRig();
    const call = callerOf(rig.base);
    try {
      const token = await member(call, rig.sent, 'vera@example.com');
      const routes: [string, string, unknown?][] = [
        ['GET', '/v1/app/nutrition/foods'],
        ['GET', '/v1/app/nutrition/diary'],
        ['POST', '/v1/app/nutrition/diary', { foodId: MISSING_ID, quantity: 1, unit: 'g' }],
        ['PATCH', `/v1/app/nutrition/diary/${MISSING_ID}`, { grams: 50 }],
        ['DELETE', `/v1/app/nutrition/diary/${MISSING_ID}`],
        ['GET', `/v1/app/nutrition/shared/${MISSING_ID}/diary`],
        ['GET', '/v1/app/nutrition/target'],
        ['POST', '/v1/app/nutrition/target/preview', { factor: 1.5 }],
        ['GET', '/v1/app/nutrition/assessment'],
        ['PUT', '/v1/app/nutrition/assessment', {}],
        ['GET', '/v1/app/nutrition/plan'],
        ['PUT', '/v1/app/nutrition/plan/meals', {}],
        ['POST', '/v1/app/nutrition/plan/copies', {}],
        ['PUT', '/v1/app/nutrition/plan/copies', {}],
        ['POST', '/v1/app/nutrition/plan/adjustments', {}],
        ['PUT', '/v1/app/nutrition/plan/portions', {}],
        ['POST', '/v1/app/nutrition/plan/outcomes', {}],
        ['DELETE', '/v1/app/nutrition/plan/outcomes/2026-12-18/lunch'],
        ['PUT', '/v1/app/nutrition/plan/shopping', {}],
        ['GET', '/v1/app/nutrition/settings'],
        ['PUT', '/v1/app/nutrition/settings', { factor: 1.5 }],
        ['GET', '/v1/app/nutrition/profile'],
        ['PUT', '/v1/app/nutrition/profile', {
          biologicalSex: 'male', birthDay: '1996-01-15', heightCm: 180, activity: 'sedentary',
        }],
        ['GET', '/v1/app/nutrition/measurements'],
        ['PUT', '/v1/app/nutrition/measurements', { values: { waistCm: 90 } }],
        ['GET', '/v1/app/nutrition/body-fat'],
        ['GET', '/v1/app/nutrition/export'],
        ['DELETE', '/v1/app/nutrition/data'],
        ['GET', '/v1/app/nutrition/day'],
        ['POST', '/v1/app/nutrition/diary/meals', {}],
        ['POST', '/v1/app/nutrition/diary/copies', {}],
        ['GET', '/v1/app/nutrition/shelf'],
        ['POST', '/v1/app/nutrition/own-foods', {}],
        ['PUT', `/v1/app/nutrition/own-foods/${MISSING_ID}`, {}],
        ['DELETE', `/v1/app/nutrition/own-foods/${MISSING_ID}`],
        ['PUT', '/v1/app/nutrition/favorites', {}],
        ['POST', '/v1/app/nutrition/saved-meals', {}],
        ['DELETE', `/v1/app/nutrition/saved-meals/${MISSING_ID}`],
        ['POST', '/v1/app/nutrition/water', {}],
        ['DELETE', `/v1/app/nutrition/water/${MISSING_ID}`],
        ['PUT', '/v1/app/nutrition/goals', {}],
        ['GET', '/v1/app/nutrition/evolution'],
        ['POST', '/v1/app/nutrition/marks', {}],
        ['DELETE', `/v1/app/nutrition/marks/${MISSING_ID}`],
      ];
      await routes.reduce(async (previous, [method, path, body]) => {
        await previous;
        expect((await call(method, path, undefined, body)).status).toBe(401);
      }, Promise.resolve());
      const badBodies: [string, string, unknown, string[]][] = [
        ['POST', '/v1/app/nutrition/diary', { foodId: MISSING_ID }, ['quantity', 'unit']],
        ['PATCH', `/v1/app/nutrition/diary/${MISSING_ID}`, { grams: 0 }, ['grams']],
        ['PATCH', `/v1/app/nutrition/diary/${MISSING_ID}`, {}, ['']],
        ['GET', '/v1/app/nutrition/foods?category=Nada', undefined, ['category']],
        ['PUT', '/v1/app/nutrition/goals', { waterMl: 10 }, ['waterMl']],
        ['PUT', '/v1/app/nutrition/goals', {}, ['']],
        ['PUT', '/v1/app/nutrition/favorites', {
          foodId: MISSING_ID, ownFoodId: MISSING_ID, favorite: true,
        }, ['']],
        ['PUT', '/v1/app/nutrition/settings', {}, ['']],
        ['POST', '/v1/app/nutrition/target/preview', { factor: 3 }, ['factor']],
        ['PUT', '/v1/app/nutrition/assessment', { history: 'x' },
          ['allergies', 'restrictions', 'routine', 'reason']],
        ['POST', '/v1/app/nutrition/plan/copies', {
          pairs: [{ fromDay: '2026-12-17', toDay: '2026-12-18' }, { fromDay: '2026-12-16', toDay: '2026-12-18' }],
        }, ['pairs']],
        ['PUT', '/v1/app/nutrition/settings', { factor: -1 }, ['factor']],
        ['PUT', '/v1/app/nutrition/profile', { biologicalSex: 'nope' },
          ['biologicalSex', 'birthDay', 'heightCm', 'activity']],
        ['PUT', '/v1/app/nutrition/measurements', { manualBodyFatPercent: 10 }, ['values']],
        ['PUT', '/v1/app/nutrition/measurements', {
          values: { waistCm: 90 },
          manualBodyFatPercent: 101,
        }, ['manualBodyFatPercent']],
      ];
      await badBodies.reduce(async (previous, [method, path, body, fields]) => {
        await previous;
        const answer = await call(method, path, token, body);
        expect(answer.status, `${method} ${path}`).toBe(400);
        expect(await answer.json()).toMatchObject({ code: 'validation_failed', fields });
      }, Promise.resolve());

      // An operator token never opens a member route (008/AC-016.1).
      const { editor } = await seedOperators(rig.database, call);
      expect((await call('GET', '/v1/app/nutrition/diary', editor)).status).toBe(401);

      // Body fat on an empty record shows no formula at all.
      const bodyFat = await call('GET', '/v1/app/nutrition/body-fat', token);
      expect(await bodyFat.json()).toEqual({ results: [] });

      // An empty measurement day answers the ten fields, all empty.
      const measurements = await call('GET', '/v1/app/nutrition/measurements', token);
      const view = await measurements.json() as {
        values: Record<string, number | null>;
        manualBodyFatPercent: number | null;
      };
      expect(Object.values(view.values)).toHaveLength(10);
      expect(Object.values(view.values).every((value) => value === null)).toBe(true);
      expect(view.manualBodyFatPercent).toBeNull();

      // An unknown or malformed food id answers 404, never a crash (008/FR-010).
      expect((await call('POST', '/v1/app/nutrition/diary', token, {
        foodId: MISSING_ID, quantity: 100, unit: 'g',
      })).status).toBe(404);
      expect((await call('POST', '/v1/app/nutrition/diary', token, {
        foodId: 'nope', quantity: 100, unit: 'g',
      })).status).toBe(404);
      expect((await call('PATCH', '/v1/app/nutrition/diary/nope', token, { grams: 50 })).status)
        .toBe(404);
      expect((await call('GET', '/v1/app/nutrition/shared/nope/diary', token)).status).toBe(403);
    } finally {
      await stopRig(rig);
    }
  }, 120_000);

  it('runs the catalog routes behind the catalog-editor role', async () => {
    const rig = await startRig();
    const call = callerOf(rig.base);
    try {
      const token = await member(call, rig.sent, 'yuri@example.com');
      const { editor, finance } = await seedOperators(rig.database, call);

      expect((await call('GET', '/v1/admin/nutrition/foods')).status).toBe(401);
      expect((await call('GET', '/v1/admin/nutrition/foods', token)).status).toBe(401);
      expect((await call('GET', '/v1/admin/nutrition/foods', finance)).status).toBe(403);
      const emptyList = await call('GET', '/v1/admin/nutrition/foods', editor);
      expect(await emptyList.json()).toEqual({ foods: [] });

      // A food without either name refuses at the schema (008/FR-013).
      expect((await call('POST', '/v1/admin/nutrition/foods', editor, {
        namePt: null, nameEn: null, category: 'Grãos', nutrients: {},
      })).status).toBe(400);
      expect((await call('POST', '/v1/admin/nutrition/foods', finance, {
        namePt: 'Arroz',
        nameEn: null,
        category: 'Grãos',
        servingUnit: null,
        servingSizeGrams: null,
        nutrients: { calories: 130 },
      })).status).toBe(403);
      const created = await call('POST', '/v1/admin/nutrition/foods', editor, {
        namePt: 'Arroz',
        nameEn: null,
        category: 'Grãos',
        servingUnit: 'g',
        servingSizeGrams: 100,
        nutrients: {
          calories: 130, protein: 5, carbohydrate: 20, fat: 3,
        },
      });
      expect(created.status).toBe(201);
      const food = await created.json() as { id: string; working: Record<string, number> };
      expect(food.working.calories).toBe(130);

      // Editing names; a missing food answers 404 everywhere.
      expect((await call('PUT', `/v1/admin/nutrition/foods/${food.id}`, editor, {})).status)
        .toBe(400);
      const renamed = await call('PUT', `/v1/admin/nutrition/foods/${food.id}`, editor, {
        namePt: 'Arroz branco', nameEn: 'White rice',
      });
      expect(await renamed.json()).toMatchObject({ namePt: 'Arroz branco', nameEn: 'White rice' });
      expect((await call('PUT', `/v1/admin/nutrition/foods/${MISSING_ID}`, editor, {
        namePt: 'Nada',
      })).status).toBe(404);
      expect((await call('POST', `/v1/admin/nutrition/foods/${MISSING_ID}/retire`, editor, {}))
        .status).toBe(404);
      expect((await call('GET', `/v1/admin/nutrition/foods/${MISSING_ID}/provenance`, editor))
        .status).toBe(404);
      expect((await call('POST', `/v1/admin/nutrition/foods/${MISSING_ID}/confirm`, editor, {
        field: 'calories', chosen: 'working',
      })).status).toBe(404);
      expect((await call('POST', `/v1/admin/nutrition/foods/${MISSING_ID}/estimates`, editor, {
        nutrient: 'calories', value: 100, minimum: 90, maximum: 110,
      })).status).toBe(404);
      expect((await call(
        'POST',
        `/v1/admin/nutrition/foods/${MISSING_ID}/estimates/calories/accept`,
        editor,
        {},
      )).status).toBe(404);

      // 008/T-124 and 023/T-021: confirm only a value from the locked food.
      await rig.database.query(
        "UPDATE foods SET glycemic_index = 53, glycemic_rank = 'community' WHERE id = :id",
        { replacements: { id: food.id } },
      );
      const confirmIndex = (value: number) => call(
        'POST',
        `/v1/admin/nutrition/foods/${food.id}/confirm`,
        editor,
        { field: 'glycemicIndex', chosen: 'working', glycemic: { value, rank: 'community' } },
      );
      // A working value alone cannot stand in for a recorded source.
      expect((await confirmIndex(53)).status).toBe(400);
      await rig.database.query(
        `INSERT INTO food_index_sources (food_id, value, rank, source, published)
         SELECT id, glycemic_index, glycemic_rank, glycemic_source, glycemic_publication
         FROM foods WHERE id = :id`,
        { replacements: { id: food.id } },
      );
      expect((await confirmIndex(59)).status).toBe(400);
      expect((await confirmIndex(53)).status).toBe(200);
      const page = await call('GET', `/v1/public/alimentos/${food.id}`);
      expect(await page.json()).toMatchObject({ glycemicIndex: 53, glycemicCommunity: true });

      // Provenance labels every field; confirmation survives; an out-of-range
      // estimate refuses; accepting copies the value to the working value (008/FR-012).
      const provenance = await call('GET', `/v1/admin/nutrition/foods/${food.id}/provenance`, editor);
      const provenanceBody = await provenance.json() as {
        fields: { field: string; working: number; snapshot: number; confirmed: boolean }[];
        estimates: unknown[];
        origin: string;
      };
      expect(provenanceBody.fields.map((field) => field.field)).toEqual([
        'calories', 'protein', 'carbohydrate', 'fat',
      ]);
      expect(provenanceBody.fields[0]).toMatchObject({ working: 130, confirmed: false });
      // Created by hand through the admin route: no import evidence, so the
      // provenance view says manual and carries no snapshot numbers (XNU-123).
      expect(provenanceBody.origin).toBe('manual');
      expect(provenanceBody.fields.every((entry) => entry.snapshot === null)).toBe(true);

      expect((await call('POST', `/v1/admin/nutrition/foods/${food.id}/confirm`, editor, {
        field: 'nope', chosen: 'working',
      })).status).toBe(400);
      const confirmed = await call('POST', `/v1/admin/nutrition/foods/${food.id}/confirm`, editor, {
        field: 'calories', chosen: 'working',
      });
      expect((await confirmed.json() as { confirmedFields: string[] }).confirmedFields.sort())
        .toEqual(['calories', 'glycemicIndex']);

      expect((await call('POST', `/v1/admin/nutrition/foods/${food.id}/estimates`, editor, {
        nutrient: 'nope', value: 1, minimum: 1, maximum: 1,
      })).status).toBe(400);
      expect((await call('POST', `/v1/admin/nutrition/foods/${food.id}/estimates`, editor, {
        nutrient: 'protein', value: 30, minimum: 1, maximum: 5,
      })).status).toBe(400);
      const submitted = await call('POST', `/v1/admin/nutrition/foods/${food.id}/estimates`, editor, {
        nutrient: 'vitaminC', value: 2, minimum: 1, maximum: 3,
      });
      expect(submitted.status).toBe(200);
      expect((await call(
        'POST',
        `/v1/admin/nutrition/foods/${food.id}/estimates/vitaminA/accept`,
        editor,
        {},
      )).status).toBe(404);
      const accepted = await call(
        'POST',
        `/v1/admin/nutrition/foods/${food.id}/estimates/vitaminC/accept`,
        editor,
        {},
      );
      expect((await accepted.json() as { working: Record<string, number | null> })
        .working.vitaminC).toBe(2);

      // The meal logged before the retire stays in the diary, but its name no
      // longer resolves (008/FR-010); a retired food refuses a new log (008/FR-013).
      const meal = await call('POST', '/v1/app/nutrition/diary', token, {
        foodId: food.id, quantity: 100, unit: 'g',
      });
      expect(meal.status).toBe(201);

      // Retiring hides the food from the member search (008/AC-013.1).
      expect((await call('POST', `/v1/admin/nutrition/foods/${food.id}/retire`, editor, {})).status)
        .toBe(200);
      const search = await call('GET', '/v1/app/nutrition/foods?q=arroz', token);
      expect(await search.json()).toEqual({ foods: [] });
      expect((await call('POST', '/v1/app/nutrition/diary', token, {
        foodId: food.id, quantity: 100, unit: 'g',
      })).status).toBe(404);

      const diary = await call('GET', '/v1/app/nutrition/diary', token);
      expect((await diary.json() as { entries: { foodName: string | null }[] })
        .entries[0]?.foodName).toBe('Arroz branco');
    } finally {
      await stopRig(rig);
    }
  }, 120_000);

  it('serves the public food page with robots and the sitemap follows the switch', async () => {
    const rig = await startRig();
    const call = callerOf(rig.base);
    try {
      const foodId = await seedFood(rig.database);
      const page = await call('GET', `/v1/public/alimentos/${foodId}`);
      expect(page.status).toBe(200);
      const pageBody = await page.json() as {
        noindex: boolean;
        listed: boolean;
        namePt: string;
        fields: { field: string; values: { kind: string; value: number }[] }[];
        diets: string[] | null;
      };
      expect(pageBody.noindex).toBe(true);
      expect(pageBody.listed).toBe(false);
      expect(pageBody.namePt).toBe('Arroz branco');
      expect(pageBody).toMatchObject({ diets: null });
      expect(JSON.stringify(pageBody)).not.toContain('source');
      const bank = await call('GET', '/v1/public/alimentos?q=Arroz');
      expect(bank.status).toBe(200);
      const bankBody = await bank.json() as {
        foods: {
          id: string; namePt: string; nameEn: string; category: string; macros: object;
          scientificName: string | null; glycemicIndex: number | null; diets: string[] | null;
          glycemicCommunity: boolean; duplicateName: boolean; aliases: string[];
        }[];
      };
      expect(bankBody.foods).toEqual([{
        id: foodId,
        namePt: 'Arroz branco',
        nameEn: 'White rice',
        category: 'Grãos',
        macros: {
          calories: 130, protein: 5, carbohydrate: 20, fat: 3,
        },
        scientificName: null,
        duplicateName: false,
        glycemicCommunity: false,
        glycemicIndex: null,
        diets: null,
        aliases: [],
      }]);
      expect(JSON.stringify(bankBody)).not.toContain('source');
      await rig.database.query(
        `INSERT INTO diet_pages (slug, name, summary, body, sort)
         VALUES ('vegana', 'Vegana', 'Sem animal.', 'Sem carne.', 1)`,
      );
      const notes = await call('GET', '/v1/public/dietas');
      expect(notes.status).toBe(200);
      expect(await notes.json()).toEqual({
        diets: [{ slug: 'vegana', name: 'Vegana', summary: 'Sem animal.' }],
      });
      await rig.database.query(
        "UPDATE foods SET diets = ARRAY['vegana'] WHERE id = :id",
        { replacements: { id: foodId } },
      );
      expect(await (await call('GET', `/v1/public/alimentos/${foodId}`)).json())
        .toMatchObject({ diets: ['vegana'] });
      expect((await call('GET', `/v1/public/alimentos/${MISSING_ID}`)).status).toBe(404);
      expect(await (await call('GET', '/v1/public/nutrition/sitemap')).json())
        .toEqual({ entries: [] });

      // After launch only a confirmed field shows; without one the page still opens.
      await rig.database.query(
        'UPDATE product_launch SET launched = true, changed_at = now() WHERE id = true',
      );
      const opened = await call('GET', `/v1/public/alimentos/${foodId}`);
      expect(opened.status).toBe(200);
      const openedBody = await opened.json() as { listed: boolean; fields: unknown[] };
      expect(openedBody.listed).toBe(false);
      expect(openedBody.fields).toEqual([]);
      const launchedBank = await call('GET', '/v1/public/alimentos?q=Arroz');
      const launchedFoods = (await launchedBank.json() as { foods: { id: string }[] }).foods;
      expect(launchedFoods.map((food) => food.id)).not.toContain(foodId);
      const confirmedId = await seedFood(rig.database, ['calories']);
      const shown = await call('GET', `/v1/public/alimentos/${confirmedId}`);
      const shownBody = await shown.json() as {
        noindex: boolean;
        listed: boolean;
        fields: { field: string }[];
      };
      expect(shownBody.noindex).toBe(false);
      expect(shownBody.listed).toBe(true);
      expect(shownBody.fields.map((field) => field.field)).toEqual(['calories']);
      const sitemap = await call('GET', '/v1/public/nutrition/sitemap');
      expect(await sitemap.json()).toEqual({ entries: [`/alimentos/${confirmedId}`] });
    } finally {
      await stopRig(rig);
    }
  }, 120_000);

  it('covers the refused, invalid, and denied paths of the remaining routes', async () => {
    const rig = await startRig();
    const call = callerOf(rig.base);
    try {
      const token = await member(call, rig.sent, 'lara@example.com');
      const { editor, finance } = await seedOperators(rig.database, call);
      const foodId = await seedFood(rig.database);

      // A scoop on a food whose serving is still the marked default refuses instead
      // of inventing grams (008/FR-002).
      const defaultFood = new PostgresFoodStore(rig.database);
      const defaultId = defaultFood.nextId();
      await defaultFood.save(new Food({
        id: defaultId,
        namePt: 'Porção padrão',
        nameEn: null,
        category: 'Outros',
        retired: false,
        flags: [],
        servingUnit: 'g',
        servingSizeGrams: 100,
        servingMarkedDefault: true,
        snapshotServingUnit: null,
        snapshotServingSizeGrams: null,
        confirmedFields: [],
        snapshot: { calories: 10 },
        working: { calories: 10 },
      }));
      const refused = await call('POST', '/v1/app/nutrition/diary', token, {
        foodId: defaultId, quantity: 1, unit: 'scoop',
      });
      expect(refused.status).toBe(400);

      // A malformed id never reaches the store (008/FR-010).
      expect((await call('DELETE', '/v1/app/nutrition/diary/nope', token)).status).toBe(404);

      // The profile reads back what was saved (008/FR-005).
      expect((await call('PUT', '/v1/app/nutrition/profile', token, {
        biologicalSex: 'female', birthDay: '1996-01-15', heightCm: 165, activity: 'active',
      })).status).toBe(200);
      const profile = await call('GET', '/v1/app/nutrition/profile', token);
      expect(await profile.json()).toMatchObject({ biologicalSex: 'female', heightCm: 165 });

      // Each macro key of the settings patch saves on its own (008/FR-007).
      expect((await call('PUT', '/v1/app/nutrition/settings', token, { fatShare: 0.3 })).status)
        .toBe(200);

      // A non-catalog operator is denied the provenance view (008/FR-016).
      expect((await call('GET', `/v1/admin/nutrition/foods/${foodId}/provenance`, finance)).status)
        .toBe(403);

      // Bad bodies and bad keys refuse before any use case runs.
      expect((await call('POST', `/v1/admin/nutrition/foods/${foodId}/confirm`, editor, {})).status)
        .toBe(400);
      expect((await call('POST', `/v1/admin/nutrition/foods/${foodId}/estimates`, editor, {})).status)
        .toBe(400);
      expect((await call(
        'POST',
        `/v1/admin/nutrition/foods/${foodId}/estimates/nope/accept`,
        editor,
        {},
      )).status).toBe(400);
    } finally {
      await stopRig(rig);
    }
  }, 120_000);

  it('opens diet pages, copies a recipe, and keeps the choice private (020)', async () => {
    const rig = await startRig();
    const call = callerOf(rig.base);
    try {
      const token = await member(call, rig.sent, 'diet@example.com');
      const other = await member(call, rig.sent, 'diet-other@example.com');
      const foodId = await seedFood(rig.database);
      const recipeId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
      await rig.database.query(
        `INSERT INTO diet_pages (slug, name, summary, body, sort)
         VALUES ('vegana', 'Vegana', 'Sem animal.', 'Sem carne.', 1)`,
      );
      await rig.database.query(
        `INSERT INTO catalog_recipes (id, slug, name, occasion, yield_portions, steps)
         VALUES (:recipeId, 'vegana-meal-1', 'Arroz', 'meal', 2, '["Cozinhe."]')`,
        { replacements: { recipeId } },
      );
      await rig.database.query(
        `INSERT INTO catalog_recipe_diets (recipe_id, diet_slug)
         VALUES (:recipeId, 'vegana')`,
        { replacements: { recipeId } },
      );
      await rig.database.query(
        `INSERT INTO catalog_recipe_items (recipe_id, position, food_id, food_name, grams)
         VALUES (:recipeId, 1, :foodId, 'Tofu', 100)`,
        { replacements: { recipeId, foodId } },
      );
      expect((await call('GET', '/v1/app/nutrition/diets')).status).toBe(401);
      const listed = await call('GET', '/v1/app/nutrition/diets', token);
      expect(listed.status).toBe(200);
      expect((await listed.json() as { suggestion: unknown }).suggestion).toBeNull();
      await rig.database.query(
        `INSERT INTO nutrition_settings (
           account_id, factor, factor_edited, goal, adjustment_kcal, protein_rate_per_kg, fat_share
         ) VALUES (:accountId, 1.5, false, 'lose-fat', 0, 1.6, 0.3)`,
        { replacements: { accountId: accountId(token) } },
      );
      const suggested = await call('GET', '/v1/app/nutrition/diets', token);
      expect((await suggested.json() as { suggestion: { dietSlug: string } }).suggestion.dietSlug)
        .toBe('low-carb');
      const routineId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
      await rig.database.query(
        `INSERT INTO routines (
           id, account_id, title, goal, days_per_week, session_minutes,
           equipment_set, level, origin, weekdays
         ) VALUES (
           :routineId, :accountId, 'Plano', 'strength', 3, 60,
           'gym', 'beginner', 'wizard', '{1,2,3,4,5,6,7}'
         )`,
        { replacements: { routineId, accountId: accountId(token) } },
      );
      const planned = await call('GET', '/v1/app/nutrition/diets', token);
      expect((await planned.json() as { suggestion: { reason: string } }).suggestion.reason)
        .toContain('plano de treino guardado');
      expect((await call('PUT', '/v1/app/nutrition/diets/suggestion', token, {})).status).toBe(200);
      const dismissedEarly = await call('GET', '/v1/app/nutrition/diets', token);
      expect((await dismissedEarly.json() as { suggestion: unknown }).suggestion).toBeNull();
      expect((await call('GET', '/v1/app/nutrition/diets/nope', token)).status).toBe(404);
      expect((await call('GET', '/v1/app/nutrition/diets/dash', token)).status).toBe(404);
      expect((await call('GET', '/v1/app/nutrition/diets/vegana', token)).status).toBe(200);
      expect((await call('GET', '/v1/app/nutrition/diet-recipes?diet=nope', token)).status).toBe(400);
      const recipes = await call('GET', '/v1/app/nutrition/diet-recipes?diet=vegana', token);
      expect(recipes.status).toBe(200);
      const list = '/v1/app/nutrition/diet-recipes';
      const refusals = [
        ['limit=0', 'limit'], ['limit=25', 'limit'], ['limit=2.5', 'limit'], ['limit=x', 'limit'],
        ['limit=', 'limit'], ['limit=1&after=nope', 'after'], [`limit=1&after=${MISSING_ID}`, 'after'],
      ] as const;
      await refusals.reduce<Promise<void>>(async (before, [query, field]) => {
        await before;
        const answer = await call('GET', `${list}?${query}`, token);
        expect(answer.status).toBe(422);
        expect(await answer.json()).toMatchObject({ code: 'validation_failed', fields: [field] });
      }, Promise.resolve());
      const page = await call('GET', `${list}?diet=vegana&limit=24`, token);
      expect(await page.json()).toMatchObject({
        recipes: [{ id: recipeId }], total: 1, next: null,
      });
      expect(await (await call('GET', `${list}?limit=24&after=${recipeId}`, token)).json())
        .toEqual({ recipes: [], total: 1, next: null });
      // Without a limit, a screen of an earlier version still reads the whole list.
      expect(await recipes.json()).toMatchObject({ total: 1, next: null });
      expect((await call('GET', `/v1/app/nutrition/diet-recipes/${recipeId}`, token)).status).toBe(200);
      expect((await call('GET', '/v1/app/nutrition/diet-recipes/nope', token)).status).toBe(404);
      const missingCopy = await call(
        'POST',
        `/v1/app/nutrition/diet-recipes/${MISSING_ID}/copy`,
        token,
        {},
      );
      expect(missingCopy.status).toBe(404);
      expect((await call(
        'POST',
        '/v1/app/nutrition/diet-recipes/nope/copy',
        token,
        {},
      )).status).toBe(404);
      const copied = await call('POST', `/v1/app/nutrition/diet-recipes/${recipeId}/copy`, token, {});
      expect(copied.status).toBe(201);
      const meal = await copied.json() as { id: string };
      await rig.database.query(
        `INSERT INTO diet_pages (slug, name, summary, body, sort)
         VALUES ('jejum-intermitente', 'Jejum', 'Janela.', 'Janela.', 2)`,
      );
      await rig.database.query(
        `INSERT INTO catalog_recipe_diets (recipe_id, diet_slug)
         VALUES (:recipeId, 'jejum-intermitente')`,
        { replacements: { recipeId } },
      );
      await rig.database.query(
        `INSERT INTO diet_menus (diet_slug, day_kind, occasion, recipe_id)
         VALUES ('jejum-intermitente', 'rest', 'meal', :recipeId)`,
        { replacements: { recipeId } },
      );
      expect((await call('PUT', '/v1/app/nutrition/diets/choice', token, {
        dietSlug: 'jejum-intermitente', fastingWindow: '16/8',
      })).status).toBe(200);
      const lowPage = await call('GET', '/v1/app/nutrition/diets/jejum-intermitente', token);
      const lowBody = await lowPage.json() as { menus: unknown[]; recipes: unknown[] };
      expect(lowBody.menus).toEqual([]);
      expect(lowBody.recipes).toHaveLength(1);
      await rig.database.query(
        'UPDATE catalog_recipe_items SET grams = 10000 WHERE recipe_id = :recipeId',
        { replacements: { recipeId } },
      );
      const fastingPage = await call('GET', '/v1/app/nutrition/diets/jejum-intermitente', token);
      expect(fastingPage.status).toBe(200);
      const fastingBody = await fastingPage.json() as { menus: { serveAt: string | null }[] };
      expect(fastingBody.menus[0]?.serveAt).toBe('15:00');
      expect((await call('PUT', '/v1/app/nutrition/diets/choice', token, {
        dietSlug: 'jejum-intermitente', fastingWindow: '16/8', windowStart: 10,
      })).status).toBe(200);
      const moved = await call('GET', '/v1/app/nutrition/diets/jejum-intermitente', token);
      const movedBody = await moved.json() as { menus: { serveAt: string | null }[] };
      expect(movedBody.menus[0]?.serveAt).toBe('13:00');
      expect((await call('GET', '/v1/app/nutrition/diets/vegana/day', token)).status).toBe(200);
      const dayView = await (await call('GET', '/v1/app/nutrition/diets/vegana/day', token)).json() as {
        target: unknown; diaryEmpty: boolean; factor: number;
      };
      expect(dayView.target).toBeNull();
      expect(dayView.diaryEmpty).toBe(true);
      expect(dayView.factor).toBe(1);
      expect((await call('GET', '/v1/app/nutrition/diets/nope/day', token)).status).toBe(404);
      expect((await call('GET', '/v1/app/nutrition/diets/vegana/day?day=nope', token)).status).toBe(422);
      expect((await call('PUT', '/v1/app/nutrition/diets/choice', token, {
        dietSlug: 'nope', fastingWindow: null,
      })).status).toBe(400);
      expect((await call('PUT', '/v1/app/nutrition/diets/choice', token, {
        dietSlug: 'vegana', fastingWindow: null,
      })).status).toBe(200);
      const active = await call('GET', '/v1/app/nutrition/diets', token);
      expect((await active.json() as { suggestion: unknown }).suggestion).toBeNull();
      expect((await call('PUT', '/v1/app/nutrition/diets/suggestion', token, {})).status).toBe(200);
      const dismissed = await call('GET', '/v1/app/nutrition/diets', token);
      expect((await dismissed.json() as { suggestion: unknown }).suggestion).toBeNull();
      expect((await call('GET', '/v1/app/nutrition/diet-tags', token)).status).toBe(200);
      expect((await call('PUT', `/v1/app/nutrition/saved-meals/${meal.id}/diets`, token, {
        diets: ['vegana'],
      })).status).toBe(200);
      expect((await call('PUT', `/v1/app/nutrition/saved-meals/${MISSING_ID}/diets`, token, {
        diets: ['vegana'],
      })).status).toBe(404);
      expect((await call('PUT', `/v1/app/nutrition/saved-meals/${meal.id}/diets`, token, {
        diets: ['nope'],
      })).status).toBe(400);
      expect((await call('PUT', '/v1/app/nutrition/saved-meals/nope/diets', token, {
        diets: ['vegana'],
      })).status).toBe(404);
      const preId = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
      await rig.database.query(
        `INSERT INTO catalog_recipes (id, slug, name, occasion, yield_portions, steps)
         VALUES (:preId, 'vegana-pre-1', 'Banana', 'pre-training', 1, '["Descasque."]')`,
        { replacements: { preId } },
      );
      await rig.database.query(
        `INSERT INTO catalog_recipe_diets (recipe_id, diet_slug)
         VALUES (:preId, 'vegana')`,
        { replacements: { preId } },
      );
      await rig.database.query(
        `INSERT INTO catalog_recipe_items (recipe_id, position, food_id, food_name, grams)
         VALUES (:preId, 1, :foodId, 'Tofu', 80)`,
        { replacements: { preId, foodId } },
      );
      await rig.database.query(
        `INSERT INTO routine_activations (id, account_id, routine_id, started_at)
         VALUES ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', :accountId, :routineId, now())`,
        { replacements: { routineId, accountId: accountId(token) } },
      );
      const training = await call('GET', '/v1/app/nutrition/diets', token);
      const trainingBody = await training.json() as {
        trainingToday: boolean; shortcut: { id: string }[];
      };
      expect(trainingBody.trainingToday).toBe(true);
      expect(trainingBody.shortcut.map((recipe) => recipe.id)).toContain(preId);
      await rig.database.query('UPDATE foods SET retired = true WHERE id = :foodId', {
        replacements: { foodId },
      });
      const refused = await call(
        'POST',
        `/v1/app/nutrition/diet-recipes/${recipeId}/copy`,
        token,
        {},
      );
      expect(refused.status).toBe(409);
      expect(await refused.json()).toMatchObject({
        code: 'retired_ingredient', fields: ['Tofu'],
      });
      const hidden = await call('GET', '/v1/app/nutrition/diets', other);
      expect((await hidden.json() as { choice: { dietSlug: string | null } }).choice.dietSlug)
        .toBeNull();
    } finally {
      await stopRig(rig);
    }
  }, 120_000);
});

describe('meal photo routes (021, delivery 2)', () => {
  const root = '/v1/app/nutrition/meal-photo';
  const jpeg = (extra = '') => ({
    dataBase64: Buffer.concat([
      Buffer.from([0xff, 0xd8]),
      Buffer.from(extra, 'latin1'),
      Buffer.from([0xff, 0xdb, 0, 3, 1, 0xff, 0xda, 0, 2, 7, 0xff, 0xd9]),
    ]).toString('base64'),
  });

  it('asks for the notice, strips the photo, counts the day, and withdraws (AC-013.1, AC-015.1)', async () => {
    const rig = await startRig(mealReader, claudeAnswer([
      {
        name: 'arroz branco', grams: 120, confidence: true, calories: 9,
      }, { name: 'Jiló' },
    ]));
    try {
      const call = callerOf(rig.base);
      const token = await member(call, rig.sent, 'photo@example.com');
      const foodId = await seedFood(rig.database);
      const send = async (method: string, path: string, body?: unknown) => {
        const answer = await call(method, `${root}${path}`, token, body);
        return [answer.status, await answer.json() as Record<string, any>] as const;
      };
      expect(await send('GET', '')).toEqual([200, { available: true, accepted: false, left: 10 }]);
      const before = rig.sent.length;
      expect((await send('POST', '/proposals', jpeg()))[1]).toMatchObject({ code: 'notice_required' });
      await send('PUT', '', { accepted: true });
      expect((await send('POST', '/proposals', { dataBase64: 'bm8=' }))[1])
        .toMatchObject({ fields: ['photo-invalid'] });
      expect(rig.sent).toHaveLength(before);

      const place = '\u00ff\u00e1\u0000\u000bGPS -23.5';
      const [status, body] = await send('POST', '/proposals', jpeg(place));
      expect(status).toBe(200);
      expect(body.foods).toEqual([
        {
          name: 'arroz branco',
          food: expect.objectContaining({
            foodId, per100: expect.objectContaining({ calories: 130 }),
          }),
          grams: 120,
          confident: true,
        },
        {
          name: 'Jiló', food: null, grams: null, confident: false,
        },
      ]);
      const [message] = JSON.parse(rig.sent.at(-1)!).messages;
      expect(message.content[0].source)
        .toEqual({ type: 'base64', media_type: 'image/jpeg', data: jpeg().dataBase64 });
      expect(await send('GET', '')).toEqual([200, { available: true, accepted: true, left: 9 }]);

      await Array.from({ length: 9 }).reduce<Promise<unknown>>(async (previous) => {
        await previous;
        return send('POST', '/proposals', jpeg());
      }, Promise.resolve());
      const full = rig.sent.length;
      expect((await send('POST', '/proposals', jpeg()))[0]).toBe(429);
      await call('DELETE', '/v1/app/nutrition/data', token);
      expect((await send('POST', '/proposals', jpeg()))[0]).toBe(409);
      expect(rig.sent).toHaveLength(full);
    } finally {
      await stopRig(rig);
    }
  }, 120_000);

  it('answers unavailable without a reader and proposes nothing (AC-015.2)', async () => {
    const rig = await startRig();
    try {
      const call = callerOf(rig.base);
      const token = await member(call, rig.sent, 'no-reader@example.com');
      const access = await call('PUT', root, token, { accepted: true });
      expect(await access.json()).toMatchObject({ available: false });
      const answer = await call('POST', `${root}/proposals`, token, jpeg());
      expect([answer.status, await answer.json()])
        .toEqual([503, { code: 'meal_reader_unavailable', fields: [] }]);
    } finally {
      await stopRig(rig);
    }
  }, 120_000);
});
