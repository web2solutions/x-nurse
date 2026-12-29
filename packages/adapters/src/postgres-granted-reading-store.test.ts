import {
  afterAll, beforeAll, describe, expect, it,
} from 'bun:test';
import type { GrantSection, GrantedPerson } from '@x-nurse/application';
import { DiaryEntry } from '@x-nurse/domain';
import type { Sequelize } from 'sequelize';
import { dryRunDatabase } from './dry-run-database';
import HealthFieldVault from './health-field-vault';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresGrantedReadingStore from './postgres-granted-reading-store';
import PostgresNutritionGrantStore from './postgres-nutrition-grant-store';
import PostgresProfessionalStore from './postgres-professional-store';

const group = '11111111-1111-4111-8111-111111111111';
const memberA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const memberB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const professional = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const stranger = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const range = { from: '2026-12-14', to: '2026-12-20' };
const sections = ['diary', 'body', 'plan', 'record', 'assessment'] as const;

const hashOf = (digit: string) => digit.repeat(64);
let next = 0;
const grantId = () => {
  next += 1;
  return `eeeeeeee-eeee-4eee-8eee-${String(next).padStart(12, '0')}`;
};

describe('access of a professional in the database (021/FR-022 to FR-026, NFR-001, NFR-004)', () => {
  let database: Sequelize;
  let vault: HealthFieldVault;
  let reading: PostgresGrantedReadingStore;
  let grants: PostgresNutritionGrantStore;
  let professionals: PostgresProfessionalStore;

  /** Runs one statement exactly as the professional does, with no help from the store. */
  const direct = (who: string, sql: string) => database.transaction(async (transaction) => {
    await database.query(`SELECT set_config('app.professional_id', '${who}', true)`, { transaction });
    await database.query('SET LOCAL ROLE app_professional', { transaction });
    return (await database.query(sql, { transaction }))[0] as Record<string, unknown>[];
  });

  /** NFR-004: a broad write fails or changes no row; a sensitive read returns no row. */
  const broadWriteOutcome = async (who: string, sql: string) => {
    try {
      const [rows, meta] = await database.transaction(async (transaction) => {
        await database.query(`SELECT set_config('app.professional_id', '${who}', true)`, { transaction });
        await database.query('SET LOCAL ROLE app_professional', { transaction });
        return database.query(sql, { transaction });
      });
      const upper = sql.trimStart().toUpperCase();
      if (upper.startsWith('SELECT')) {
        return (rows as unknown[]).length > 0 ? 'done' : 'refused';
      }
      const rowCount = (meta as { rowCount?: number }).rowCount ?? 0;
      return rowCount > 0 ? 'done' : 'refused';
    } catch {
      return 'refused';
    }
  };

  /** Invites, accepts, and confirms; the answer is the person in the professional's list. */
  const open = async (
    memberId: string,
    digit: string,
    wanted: readonly GrantSection[],
  ): Promise<GrantedPerson> => {
    const grant = await grants.invite(memberId, {
      id: grantId(), sections: wanted, periodDays: 30, tokenHash: hashOf(digit),
    });
    expect(await reading.accept(professional, hashOf(digit))).toBe('accepted');
    expect(await grants.confirm(memberId, grant.id)).toBe(true);
    return (await reading.people(professional)).find((one) => one.id === grant.id)!;
  };

  beforeAll(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    vault = new HealthFieldVault({ k1: Buffer.alloc(32, 4) });
    reading = new PostgresGrantedReadingStore(database, vault);
    grants = new PostgresNutritionGrantStore(database);
    professionals = new PostgresProfessionalStore(database);
    await database.query(`INSERT INTO groups (id, group_id, time_zone) VALUES ('${group}', '${group}', 'America/Sao_Paulo')`);
    await database.query(
      `INSERT INTO accounts (id, group_id, email, time_zone, email_confirmed_at) VALUES
         ('${memberA}', '${group}', 'a@example.com', 'America/Sao_Paulo', now()),
         ('${memberB}', '${group}', 'b@example.com', 'America/Sao_Paulo', now())`,
    );
    await database.query(
      `INSERT INTO members (id, group_id, account_id, name, role) VALUES
         (gen_random_uuid(), '${group}', '${memberA}', 'Ana', 'owner'),
         (gen_random_uuid(), '${group}', '${memberB}', 'Bruno', 'dependent')`,
    );
    await database.query(
      `INSERT INTO professional_accounts
         (id, email, name, council, region, registration, status, created_at) VALUES
         ('${professional}', 'nutri@example.com', 'Clara', 'CRN', '3', '12345', 'approved', now()),
         ('${stranger}', 'other@example.com', 'Davi', 'CRN', '3', '54321', 'pending', now())`,
    );
    await database.query(
      `INSERT INTO weight_records (account_id, local_day, weight_kg) VALUES
         ('${memberA}', '2026-12-16', 70.5),
         ('${memberB}', '2026-12-16', 90)`,
    );
  }, 60_000);

  afterAll(async () => {
    await database.close();
  });

  it('opens nothing before the confirmation and only the granted section after it', async () => {
    const grant = await grants.invite(memberA, {
      id: grantId(), sections: ['body'], periodDays: 30, tokenHash: hashOf('1'),
    });
    expect(grant.state).toBe('invited');
    expect(await reading.accept(stranger, hashOf('1'))).toBe('not_approved');
    expect(await reading.accept(professional, hashOf('1'))).toBe('accepted');
    expect(await reading.accept(professional, hashOf('1'))).toBe('invalid');
    expect(await reading.people(professional)).toEqual([]);
    expect(await reading.waiting(professional)).toEqual([{ id: grant.id, name: 'Ana' }]);
    expect(await reading.waiting(stranger)).toEqual([]);
    expect(await direct(professional, 'SELECT account_id FROM weight_records')).toEqual([]);

    // Another member cannot confirm it.
    expect(await grants.confirm(memberB, grant.id)).toBe(false);
    expect(await grants.confirm(memberA, grant.id)).toBe(true);
    const [person] = await reading.people(professional);
    expect(person).toMatchObject({ name: 'Ana', memberId: memberA, sections: ['body'] });
    expect(await reading.waiting(professional)).toEqual([]);
    const body = await reading.read(professional, person!, 'body', range);
    expect(body).toEqual({
      section: 'body', weights: [{ localDay: '2026-12-16', weightKg: 70.5 }], measurements: [],
    });
    const refused = await Promise.all(sections.filter((one) => one !== 'body').map((one) => (
      reading.read(professional, person!, one, range)
    )));
    expect(refused).toEqual([null, null, null, null]);
    expect(await reading.read(stranger, person!, 'body', range)).toBeNull();
    // The row-level policy limits a read that skips the store to the one member.
    expect(await direct(professional, 'SELECT account_id FROM weight_records'))
      .toEqual([{ account_id: memberA }]);
    expect(await direct(stranger, 'SELECT account_id FROM weight_records')).toEqual([]);
    expect((await grants.reads(memberA, 10)).map(({ professionalName, section }) => (
      [professionalName, section]
    ))).toEqual([['Clara', 'body']]);
    expect(await grants.reads(memberB, 10)).toEqual([]);
  });

  it('ends the period at the start of a day in the time zone of the member', async () => {
    const [row] = (await database.query(
      `SELECT to_char(expires_at AT TIME ZONE 'America/Sao_Paulo', 'HH24:MI') AS hour,
              (expires_at AT TIME ZONE 'America/Sao_Paulo')::date
                - (confirmed_at AT TIME ZONE 'America/Sao_Paulo')::date AS days
         FROM nutrition_grants WHERE account_id = '${memberA}' AND confirmed_at IS NOT NULL`,
    ))[0] as { hour: string; days: number }[];
    expect(row).toEqual({ hour: '00:00', days: 31 });
  });

  it('refuses broad writes and saves through the store when the grant allows (033/FR-009)', async () => {
    const person = await open(memberA, '2', sections);
    const abusive = [
      `UPDATE weight_records SET weight_kg = 1 WHERE account_id = '${memberB}'`,
      'DELETE FROM weight_records',
      'DELETE FROM diary_entries',
      'UPDATE nutrition_grants SET ended_at = NULL',
      'DELETE FROM nutrition_grant_reads',
      'SELECT password_hash FROM account_credentials',
      `SELECT token_hash FROM nutrition_grants WHERE account_id = '${memberB}'`,
      'SELECT id FROM lab_results',
    ];
    await abusive.reduce(async (waiting, sql) => {
      await waiting;
      expect(await broadWriteOutcome(professional, sql)).toBe('refused');
    }, Promise.resolve());
    expect(await reading.saveBody(professional, person, '2026-12-25', 71.2, null)).toBe(true);
    const outsideRange = { from: '2026-12-25', to: '2026-12-25' };
    const body = await reading.read(professional, person, 'body', outsideRange);
    expect((body as { weights: { localDay: string; weightKg: number }[] }).weights)
      .toEqual(expect.arrayContaining([{ localDay: '2026-12-25', weightKg: 71.2 }]));
    expect(await reading.savePlan(professional, person, '2026-12-25', 'lunch', [{
      id: 'ffffffff-ffff-4fff-8fff-fffffffffff1',
      foodId: null,
      ownFoodId: null,
      foodName: 'Arroz',
      grams: 120,
    }])).toBe(true);
    const plan = await reading.read(professional, person, 'plan', outsideRange);
    type PlanDay = {
      meals: { mealSlot: string; items: { foodName: string; grams: number }[] }[];
    };
    const meals = (plan as { days: PlanDay[] }).days.flatMap(({ meals: slots }) => slots);
    expect(meals.some((meal) => (
      meal.mealSlot === 'lunch'
      && meal.items.some((item) => item.foodName === 'Arroz' && item.grams === 120)
    ))).toBe(true);
    expect((await grants.reads(memberA, 20)).map(({ section }) => section).sort())
      .toEqual(expect.arrayContaining(['body', 'plan']));
    expect(await reading.appendDiary(professional, person, [])).toBe(false);
    expect(await reading.appendDiary(professional, person, [DiaryEntry.restore({
      memberId: memberA,
      localDay: '2026-12-25',
      foodId: null,
      ownFoodId: null,
      foodName: 'Arroz',
      grams: 100,
      nutrients: {
        calories: 130, protein: 2.7, carbohydrate: 28, fat: 0.3,
      },
      mealSlot: 'lunch',
      eatenAt: '12:00',
    })])).toBe(true);
    expect(await reading.saveCheckIn(professional, person, {
      localDay: '2026-12-25',
      hunger: 3,
      energy: 4,
      digestion: 3,
      sleepHours: 7.5,
      note: 'Coverage check-in',
    }, vault.seal(JSON.stringify({
      hunger: 3, energy: 4, digestion: 3, sleepHours: 7.5, note: 'Coverage check-in',
    })))).toBe(true);
    expect(await reading.saveAssessment(professional, person, {
      history: 'None',
      allergies: '',
      restrictions: '',
      routine: 'Walks',
      reason: 'Coverage',
      updatedOn: '2026-12-25',
    }, '2026-12-25', vault.seal(JSON.stringify({
      history: 'None', allergies: '', restrictions: '', routine: 'Walks', reason: 'Coverage',
    })))).toBe(true);
    expect(await reading.saveBody(professional, person, '2026-12-26', null, {
      values: { waistCm: 81, neckCm: null },
      manualBodyFatPercent: 15,
    })).toBe(true);
    const measured = await reading.read(professional, person, 'body', {
      from: '2026-12-26', to: '2026-12-26',
    });
    expect((measured as { measurements: { localDay: string }[] }).measurements)
      .toEqual(expect.arrayContaining([expect.objectContaining({ localDay: '2026-12-26' })]));
    // A failure of the database is no closed grant: it goes on, so that it is kept (038/AC-009.1).
    await expect(reading.saveCheckIn(professional, person, {
      localDay: 'not a day', hunger: 1, energy: 1, digestion: 1, sleepHours: 6, note: '',
    }, vault.seal('{}'))).rejects.toThrow('invalid input syntax');
    const closed = { ...person, memberId: memberB };
    const entry = DiaryEntry.restore({
      memberId: memberB,
      localDay: '2026-12-25',
      foodId: null,
      ownFoodId: null,
      foodName: 'Feijão',
      grams: 80,
      nutrients: {
        calories: 100, protein: 7, carbohydrate: 18, fat: 0.5,
      },
      mealSlot: 'dinner',
      eatenAt: null,
    });
    expect(await reading.appendDiary(professional, closed, [entry])).toBe(false);
    expect(await reading.saveCheckIn(professional, closed, {
      localDay: '2026-12-25',
      hunger: 1,
      energy: 1,
      digestion: 1,
      sleepHours: 6,
      note: '',
    }, vault.seal('{}'))).toBe(false);
    expect(await reading.saveBody(professional, closed, '2026-12-26', 70, null)).toBe(false);
    expect(await reading.saveAssessment(professional, closed, {
      history: '',
      allergies: '',
      restrictions: '',
      routine: '',
      reason: '',
      updatedOn: '2026-12-25',
    }, '2026-12-25', vault.seal('{}'))).toBe(false);
    expect(await reading.savePlan(professional, closed, '2026-12-25', 'lunch', [{
      id: 'ffffffff-ffff-4fff-8fff-fffffffffff2',
      foodId: null,
      ownFoodId: null,
      foodName: 'Feijão',
      grams: 80,
    }])).toBe(false);
    await database.query(
      `INSERT INTO plan_outcomes (account_id, local_day, meal_slot, outcome, entry_ids)
       VALUES ('${memberA}', '2026-12-27', 'lunch', 'eaten', '[]')
       ON CONFLICT DO NOTHING`,
    );
    await expect(reading.savePlan(professional, person, '2026-12-27', 'lunch', [{
      id: 'ffffffff-ffff-4fff-8fff-fffffffffff3',
      foodId: null,
      ownFoodId: null,
      foodName: 'Ovos',
      grams: 90,
    }])).rejects.toThrow('meal_closed');
    await database.query(`DELETE FROM nutrition_assessments WHERE account_id = '${memberA}'`);
  });

  it('stops at the end, the expiry, and the suspension', async () => {
    const person = await open(memberA, '3', ['body']);
    const read = () => reading.read(professional, person, 'body', range);
    expect(await read()).not.toBeNull();

    await database.query(
      `UPDATE nutrition_grants SET expires_at = now() - interval '1 second' WHERE id = '${person.id}'`,
    );
    expect(await read()).toBeNull();
    expect((await grants.list(memberA)).find(({ id }) => id === person.id)!.state).toBe('expired');
    expect(await grants.renew(memberA, person.id, 90)).toBe(true);
    expect(await read()).not.toBeNull();

    await database.query(
      `UPDATE professional_accounts SET status = 'suspended' WHERE id = '${professional}'`,
    );
    expect(await read()).toBeNull();
    expect(await reading.people(professional)).toEqual([]);
    await database.query(
      `UPDATE professional_accounts SET status = 'approved' WHERE id = '${professional}'`,
    );
    expect(await grants.setSections(memberA, person.id, ['diary'])).toBe(true);
    expect(await read()).toBeNull();
    expect(await grants.end(memberB, person.id)).toBe(false);
    expect(await grants.end(memberA, person.id)).toBe(true);
    expect(await reading.read(professional, person, 'diary', range)).toBeNull();
    expect(await grants.renew(memberA, person.id, 30)).toBe(false);
  });

  it('reads each section as the member recorded it, and only inside the range', async () => {
    const insert = (table: string, columns: string, rows: string) => (
      database.query(`INSERT INTO ${table} (account_id, ${columns}) VALUES ${rows}`)
    );
    const mine = (values: string) => `('${memberA}', ${values})`;
    await insert('recorded_targets', 'effective_day, calories, protein_grams, carbohydrate_grams, fat_grams', [
      mine("'2026-12-01', 2000, 120, 220, 60"), mine("'2026-12-17', 1800, 130, 180, 55"),
    ].join());
    await insert('diary_entries', 'id, local_day, food_name, grams, nutrients, meal_slot, eaten_at', [
      mine("gen_random_uuid(), '2026-12-16', 'Arroz', 150, '{\"calories\":195,\"protein\":4}', 'lunch', '12:30'"),
      mine("gen_random_uuid(), '2026-12-13', 'Fora da semana', 10, '{}', NULL, NULL"),
      `('${memberB}', gen_random_uuid(), '2026-12-16', 'De outra pessoa', 10, '{}', NULL, NULL)`,
    ].join());
    await insert('measurements', 'local_day, waist_cm, manual_body_fat_percent', mine("'2026-12-15', 80.5, 18"));
    await insert('plan_items', 'id, local_day, meal_slot, position, food_name, grams', [
      mine("gen_random_uuid(), '2026-12-18', 'dinner', 1, 'Salada', 80"),
      mine("gen_random_uuid(), '2026-12-18', 'dinner', 0, 'Peixe', 120"),
    ].join());
    await insert('plan_outcomes', 'local_day, meal_slot, outcome, entry_ids', mine("'2026-12-18', 'dinner', 'eaten', '[]'"));
    const answers = {
      hunger: 4, energy: null, digestion: 3, sleepHours: 7.5, note: 'Dormi tarde',
    };
    const sheet = {
      reason: 'Correr', history: '', allergies: 'Amendoim', restrictions: '', routine: '',
    };
    await insert('day_check_ins', 'local_day, answers_sealed', mine(`'2026-12-16', '${vault.seal(JSON.stringify(answers))}'`));
    await insert('nutrition_assessments', 'answers_sealed, updated_on', mine(`'${vault.seal(JSON.stringify(sheet))}', '2026-12-10'`));

    const person = await open(memberA, '7', sections);
    const read = (section: GrantSection) => reading.read(professional, person, section, range);
    const diary = await read('diary');
    expect(diary).toMatchObject({ section: 'diary' });
    const { days } = diary as Extract<typeof diary, { section: 'diary' }>;
    expect(days).toHaveLength(7);
    expect(days.flatMap(({ entries }) => entries)).toEqual([{
      foodName: 'Arroz',
      grams: 150,
      mealSlot: 'lunch',
      eatenAt: '12:30',
      nutrients: {
        calories: 195, protein: 4, carbohydrate: null, fat: null,
      },
    }]);
    // Each day has the last target recorded up to it.
    expect(days.map(({ target }) => target?.calories))
      .toEqual([2000, 2000, 2000, 1800, 1800, 1800, 1800]);
    const body = await read('body');
    expect(body).toMatchObject({
      measurements: [{ localDay: '2026-12-15', manualBodyFatPercent: 18 }],
    });
    expect((body as Extract<typeof body, { section: 'body' }>).measurements[0]!.values)
      .toMatchObject({ waistCm: 80.5, neckCm: null });
    const plan = await read('plan') as Extract<typeof body, { section: 'plan' }>;
    expect(plan.days.flatMap(({ meals }) => meals)).toEqual([{
      mealSlot: 'dinner',
      outcome: 'eaten',
      items: [{ foodName: 'Peixe', grams: 120 }, { foodName: 'Salada', grams: 80 }],
    }]);
    expect(await read('record'))
      .toEqual({ section: 'record', checkIns: [{ localDay: '2026-12-16', ...answers }] });
    expect(await read('assessment'))
      .toEqual({ section: 'assessment', assessment: { ...sheet, updatedOn: '2026-12-10' } });
  });

  it('replaces a waiting invitation and refuses one past its 7 days', async () => {
    const invite = (digit: string) => grants.invite(memberB, {
      id: grantId(), sections: ['diary'], periodDays: 90, tokenHash: hashOf(digit),
    });
    await invite('4');
    const { id } = await invite('5');
    expect(await reading.accept(professional, hashOf('4'))).toBe('invalid');
    await database.query(
      `UPDATE nutrition_grants SET invite_expires_at = now() - interval '1 second' WHERE id = '${id}'`,
    );
    expect(await reading.accept(professional, hashOf('5'))).toBe('invalid');
  });

  it('shows nothing when the history cannot be written', async () => {
    const person = await open(memberB, '6', ['body']);
    await database.query('REVOKE INSERT (grant_id, account_id, section) ON nutrition_grant_reads FROM app_professional');
    const result = await reading.read(professional, person, 'body', range)
      .then(() => 'read', () => 'failed');
    await database.query('GRANT INSERT (grant_id, account_id, section) ON nutrition_grant_reads TO app_professional');
    expect(result).toBe('failed');
    expect(await reading.read(professional, person, 'body', range)).not.toBeNull();
  });

  it('ends the access with the professional account and keeps the name in the history', async () => {
    await professionals.remove(professional, new Date());
    expect((await grants.list(memberB))[0]).toMatchObject({
      state: 'ended', professional: { name: 'Clara', registration: '12345' },
    });
    expect((await grants.reads(memberB, null))[0]!.professionalName).toBe('Clara');
    await grants.purge(memberB);
    expect(await grants.list(memberB)).toEqual([]);
    expect(await grants.reads(memberB, null)).toEqual([]);
  });
});
