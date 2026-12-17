import { createRequire } from 'node:module';
import {
  DeviceAlertTick, DevicePush, NutritionReminderRun, type PushMessage, type PushSender,
} from '@x-nurse/application';
import { NutritionReminders, type NutritionReminderChoices } from '@x-nurse/domain';
import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import type { QueryInterface, Sequelize } from 'sequelize';
import { dryRunDatabase } from './dry-run-database';
import { withAccount } from './group-access';
import HealthFieldVault from './health-field-vault';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresAlertsStore from './postgres-alerts-store';
import PostgresCheckInStore from './postgres-check-in-store';
import PostgresReminderStore from './postgres-reminder-store';

type Migration = {
  up(input: { context: QueryInterface }): Promise<void>;
  down(input: { context: QueryInterface }): Promise<void>;
};

const migration = createRequire(import.meta.url)(
  '../migrations/20261219100000-nutrition-routine.cjs',
) as Migration;

const group = '11111111-1111-4111-8111-111111111111';
const memberA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const memberB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const food = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const device = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

const both: NutritionReminderChoices = {
  meals: { ...NutritionReminders.initial.meals, enabled: true },
  water: { ...NutritionReminders.initial.water, enabled: true },
};
const messages = {
  meal: { title: 'Refeição', body: 'Registre', topic: 'meal' },
  water: { title: 'Água', body: 'Some', topic: 'water' },
} as const;

describe('nutrition routine (014/FR-060 to FR-062)', () => {
  let database: Sequelize;
  let checkIns: PostgresCheckInStore;
  let reminders: PostgresReminderStore;
  let sent: PushMessage[];
  let answer: 'delivered' | 'invalid' | 'failed';
  let now: Date;

  beforeEach(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    await database.query(
      `INSERT INTO groups (id, group_id, time_zone) VALUES ('${group}', '${group}', 'America/Sao_Paulo')`,
    );
    await database.query(
      `INSERT INTO accounts (id, group_id, email, time_zone, email_confirmed_at) VALUES
         ('${memberA}', '${group}', 'a@example.com', 'UTC', now()),
         ('${memberB}', '${group}', 'b@example.com', 'UTC', now())`,
    );
    const vault = new HealthFieldVault({ k1: Buffer.alloc(32, 7) });
    checkIns = new PostgresCheckInStore(database, vault);
    reminders = new PostgresReminderStore(database);
    sent = [];
    answer = 'delivered';
    now = new Date('2026-12-17T15:35:00Z');
  }, 60_000);

  afterEach(async () => {
    await database.close();
  });

  const sender: PushSender = {
    send: async (_device, message) => {
      if (answer === 'failed') throw new Error('push down');
      if (answer === 'delivered') sent.push(message);
      return answer;
    },
  };
  const run = (withSender: PushSender | null = sender) => new DeviceAlertTick([
    new NutritionReminderRun({
      store: reminders,
      push: new DevicePush(new PostgresAlertsStore(database), withSender),
      clock: { now: () => now },
      messages,
    }),
  ]).run();
  const addDevice = () => database.query(
    `INSERT INTO device_registrations (id, account_id, group_id, endpoint, keys)
     VALUES ('${device}', '${memberA}', '${group}', 'https://push.test/one', '{"p256dh":"p","auth":"a"}')`,
  );
  const logLunch = () => withAccount(database, memberA, async (transaction) => {
    await database.query(
      `INSERT INTO diary_entries (id, account_id, food_id, grams, nutrients, local_day, meal_slot)
       VALUES (gen_random_uuid(), '${memberA}', '${food}', 100, '{}', '2026-12-17', 'lunch')`,
      { transaction },
    );
  });

  it('keeps one sealed record for each day, apart from other accounts', async () => {
    const day = {
      localDay: '2026-12-16', hunger: 4, energy: 2, digestion: null, sleepHours: 5.5, note: 'Viagem longa',
    };
    await checkIns.save(memberA, day);
    await checkIns.save(memberA, { ...day, localDay: '2026-12-17', hunger: 3 });
    await checkIns.save(memberA, { ...day, localDay: '2026-12-17', hunger: 1 });
    expect(await checkIns.read(memberA, '2026-12-16')).toEqual(day);
    expect(await checkIns.between(memberA, '2026-12-17', '2026-12-18')).toEqual([
      { ...day, localDay: '2026-12-17', hunger: 1 },
    ]);
    expect(await checkIns.exportRows(memberB)).toEqual([]);
    const [rows] = await database.query('SELECT answers_sealed FROM day_check_ins');
    expect(rows).toHaveLength(2);
    expect(JSON.stringify(rows)).not.toContain('Viagem');

    await checkIns.remove(memberA, '2026-12-16');
    expect(await checkIns.read(memberA, '2026-12-16')).toBeNull();
    await checkIns.purge(memberB);
    expect(await checkIns.exportRows(memberA)).toHaveLength(1);
    await checkIns.purge(memberA);
    expect(await checkIns.exportRows(memberA)).toEqual([]);
  });

  it('stores the reminder choices and deletes them on request', async () => {
    expect(await reminders.read(memberA)).toBeNull();
    await reminders.save(memberA, NutritionReminders.initial);
    expect(await reminders.enabled()).toEqual([]);
    await reminders.save(memberA, both);
    expect(await reminders.read(memberA)).toEqual(both);
    expect(await reminders.read(memberB)).toBeNull();
    expect(await reminders.enabled()).toEqual([
      { accountId: memberA, timeZone: 'America/Sao_Paulo', choices: both },
    ]);
    await reminders.purge(memberA);
    expect(await reminders.read(memberA)).toBeNull();
  });

  it('sends a reminder once at the time of the group (AC-061.2)', async () => {
    await reminders.save(memberA, both);
    await addDevice();
    expect(await run()).toMatchObject({ affected: 1, failures: 0, invalid: 0 });
    expect(sent).toEqual([messages.meal]);
    expect(await run()).toMatchObject({ affected: 0 });
    now = new Date('2026-12-17T16:00:00Z');
    expect(await run()).toMatchObject({ affected: 1 });
    expect(sent).toEqual([messages.meal, messages.water]);
  });

  it('skips a meal that has an entry, and only that account is read (AC-061.3)', async () => {
    await database.query(
      `INSERT INTO foods (id, name_pt, category, retired, flags, serving_unit, serving_size_grams,
         serving_marked_default, snapshot_serving_unit, snapshot_serving_size_grams)
       VALUES ('${food}', 'Arroz', 'Outros', false, '{}', 'g', 100, false, 'g', 100)`,
    );
    await logLunch();
    expect(await reminders.loggedMeals(memberA, '2026-12-17')).toEqual([]);
    await reminders.save(memberA, both);
    await addDevice();
    expect(await reminders.loggedMeals(memberA, '2026-12-17')).toEqual(['lunch']);
    expect(await run()).toMatchObject({ affected: 0 });
    expect(sent).toEqual([]);
  });

  it('tries again after a failure, and drops a refused address', async () => {
    await reminders.save(memberA, both);
    await addDevice();
    expect(await run(null)).toMatchObject({ affected: 0, skipped: 1 });
    answer = 'failed';
    expect(await run()).toMatchObject({ affected: 0, failures: 1 });
    answer = 'delivered';
    expect(await run()).toMatchObject({ affected: 1 });
    now = new Date('2026-12-17T16:00:00Z');
    answer = 'invalid';
    expect(await run()).toMatchObject({ affected: 0, invalid: 1 });
    expect(await run()).toMatchObject({ affected: 0, invalid: 0, skipped: 1 });
  });

  it('forgets what it sent after a week', async () => {
    await reminders.recordSent(memberA, '2026-12-09', 'meal:lunch');
    await reminders.recordSent(memberA, '2026-12-10', 'meal:lunch');
    await reminders.recordSent(memberA, '2026-12-10', 'meal:lunch');
    await run();
    expect(await reminders.sentKeys(memberA, '2026-12-09')).toEqual([]);
    expect(await reminders.sentKeys(memberA, '2026-12-10')).toEqual(['meal:lunch']);
  });

  it('gives the job no food and the operator nothing (014/FR-062)', async () => {
    const as = (role: string, sql: string) => database.transaction(async (transaction) => {
      await database.query(`SET LOCAL ROLE ${role}`, { transaction });
      await database.query(sql, { transaction });
    });
    await expect(as('app_job', 'SELECT food_name FROM diary_entries')).rejects.toThrow(/permission denied/u);
    await expect(as('app_job', 'SELECT nutrients FROM diary_entries')).rejects.toThrow(/permission denied/u);
    await expect(as('app_job', 'SELECT account_id FROM day_check_ins')).rejects.toThrow(/permission denied/u);
    await expect(as('app_operator', 'SELECT account_id FROM day_check_ins')).rejects.toThrow(/permission denied/u);
    await expect(as('app_operator', 'SELECT account_id FROM nutrition_reminders')).rejects.toThrow(/permission denied/u);
    await expect(withAccount(database, memberB, (transaction) => database.query(
      `INSERT INTO day_check_ins VALUES ('${memberA}', '2026-12-17', 'v1.x')`,
      { transaction },
    ))).rejects.toThrow(/row-level security/u);
  });

  it('undoes and applies itself again', async () => {
    const context = database.getQueryInterface();
    await migration.down({ context });
    await expect(database.query('SELECT 1 FROM day_check_ins')).rejects.toThrow(/does not exist/u);
    await migration.up({ context });
    expect(await reminders.read(memberA)).toBeNull();
  });
});
