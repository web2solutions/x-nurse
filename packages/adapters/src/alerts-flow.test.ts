import { randomUUID } from 'node:crypto';
import {
  AlertPreferences,
  DeviceAlerts,
  GroupFeed,
  type ActiveDevice,
  type CustomerContext,
  type PushSender,
} from '@x-nurse/application';
import { defaultAlertPreference } from '@x-nurse/domain';
import type { Sequelize } from 'sequelize';
import {
  afterEach, beforeEach, describe, expect, it,
} from 'bun:test';
import { dryRunDatabase } from './dry-run-database';
import { migrateUp, migrationsDirectory } from './migrate';
import PostgresAlertsStore from './postgres-alerts-store';
import UuidSource from './uuid-source';

const timeZone = 'UTC';

// 001/FR-025 (AC-025.1), 001/FR-047 (AC-047.1), and 002/FR-011 on a real Postgres engine: the
// feed derives the day's facts on read, the preference gates the tick, a refused address is
// marked invalid and swept 30 days later, and a repeated tick never resends a dose.
describe('device alerts on Postgres (001/FR-025, FR-047; 002/FR-011)', () => {
  let database: Sequelize;
  let store: PostgresAlertsStore;
  let accountId: string;
  let groupId: string;
  let memberId: string;
  let customer: CustomerContext;
  let now: Date;
  let sent: { endpoint: string; payload: { title: string; body: string } }[];
  let refused: Set<string>;
  let sender: PushSender;

  beforeEach(async () => {
    database = await dryRunDatabase();
    await migrateUp(database, migrationsDirectory);
    now = new Date('2026-12-14T12:00:00Z');
    accountId = randomUUID();
    groupId = randomUUID();
    memberId = randomUUID();
    customer = {
      accountId, groupId, timeZone, confirmationMode: 'manual', memberId, role: 'owner',
    };
    await database.query('INSERT INTO groups (id, group_id, time_zone) VALUES (:id, :id, :tz)', {
      replacements: { id: groupId, tz: timeZone },
    });
    await database.query(
      `INSERT INTO accounts (id, group_id, email, time_zone)
       VALUES (:id, :groupId, 'ana@example.com', :tz)`,
      { replacements: { id: accountId, groupId, tz: timeZone } },
    );
    await database.query(
      `INSERT INTO members (id, group_id, name, role, account_id)
       VALUES (:id, :groupId, 'Ana', 'owner', :accountId)`,
      { replacements: { id: memberId, groupId, accountId } },
    );
    store = new PostgresAlertsStore(database);
    sent = [];
    refused = new Set();
    sender = {
      send: (device: ActiveDevice, payload: { title: string; body: string }) => {
        if (refused.has(device.endpoint)) return Promise.resolve('invalid' as const);
        sent.push({ endpoint: device.endpoint, payload });
        return Promise.resolve('delivered' as const);
      },
    };
  }, 60_000);

  afterEach(async () => {
    await database.close();
  });

  const preferences = () => new AlertPreferences(store, new UuidSource());
  const tick = (withSender: PushSender | null = sender) => new DeviceAlerts({
    store,
    sender: withSender,
    clock: { now: () => now },
    payload: { title: 'Lembrete', body: 'Há uma dose na janela.' },
  });

  const seedProtocol = async (createdAt: string, name = 'Protocolo A') => {
    const id = randomUUID();
    await database.query(
      `INSERT INTO protocols (id, group_id, kind, name, dose_mg, frequency, first_time, state,
         started_on, created_at)
       VALUES (:id, :groupId, 'peptide', :name, 5, 'daily', '08:00', 'active', '2026-12-14',
         :createdAt)`,
      {
        replacements: {
          id, groupId, name, createdAt,
        },
      },
    );
    return id;
  };

  const seedItem = async (row: {
    name: string; totalMg: number; expiresOn?: string; state?: string;
  }) => {
    const id = randomUUID();
    await database.query(
      `INSERT INTO inventory_items (id, group_id, product_name, quantity_mode, state, total_mg,
         expires_on)
       VALUES (:id, :groupId, :name, 'mass', :state, :totalMg, :expiresOn)`,
      {
        replacements: {
          id,
          groupId,
          name: row.name,
          state: row.state ?? 'in_use',
          totalMg: row.totalMg,
          expiresOn: row.expiresOn ?? null,
        },
      },
    );
    return id;
  };

  const seedDose = async (row: {
    protocolId?: string; itemId?: string; dueOn: string; dueTime: string; doseMg: number;
    state?: string; decidedAt?: string;
  }) => {
    const id = randomUUID();
    await database.query(
      `INSERT INTO scheduled_doses (id, group_id, state, protocol_id, item_id, due_on, due_time,
         dose_mg, decided_at)
       VALUES (:id, :groupId, :state, :protocolId, :itemId, :dueOn, :dueTime, :doseMg, :decidedAt)`,
      {
        replacements: {
          id,
          groupId,
          state: row.state ?? 'pending',
          protocolId: row.protocolId ?? null,
          itemId: row.itemId ?? null,
          dueOn: row.dueOn,
          dueTime: row.dueTime,
          doseMg: row.doseMg,
          decidedAt: row.decidedAt ?? null,
        },
      },
    );
    return id;
  };

  const seedReconstitution = async (itemId: string, occurredAt: string) => {
    await database.query(
      `INSERT INTO usage_logs (id, group_id, item_id, quantity, kind, occurred_at)
       VALUES (:id, :groupId, :itemId, 0, 'reconstitution', :occurredAt)`,
      {
        replacements: {
          id: randomUUID(), groupId, itemId, occurredAt,
        },
      },
    );
  };

  const savePreference = async (enabled: boolean, windowStart = '08:00', windowEnd = '22:00') => {
    const saved = await preferences().write(customer, {
      enabled, windowStart, windowEnd, leadMinutes: 15,
    });
    expect(saved.status).toBe('ok');
  };

  const registerDevice = async (endpoint: string, at: Date = now) => {
    await preferences().register(customer, {
      endpoint, keys: { p256dh: 'p', auth: 'a' }, platform: 'web', at,
    });
    const devices = await preferences().devices(customer);
    return devices[devices.length - 1]!.id;
  };

  it('derives the five feed facts of the local day, newest first (001/FR-025, AC-025.1)', async () => {
    const protocolId = await seedProtocol('2026-12-14T09:00:00Z');
    const itemId = await seedItem({ name: 'Tirzepatida 10mg', totalMg: 10 });
    await seedDose({
      protocolId,
      itemId,
      dueOn: '2026-12-14',
      dueTime: '08:00',
      doseMg: 5,
      state: 'taken',
      decidedAt: '2026-12-14T11:00:00Z',
    });
    await seedReconstitution(itemId, '2026-12-14T10:00:00Z');
    const expiringId = await seedItem({ name: 'BPC 5mg', totalMg: 5, expiresOn: '2026-12-14' });
    const lowId = await seedItem({ name: 'CJC 2mg', totalMg: 2 });
    await database.query(
      `INSERT INTO usage_logs (id, group_id, item_id, quantity, kind, occurred_at)
       VALUES (:id, :groupId, :itemId, 1.5, 'dose', '2026-12-13T12:00:00Z')`,
      { replacements: { id: randomUUID(), groupId, itemId: lowId } },
    );
    await seedDose({
      itemId: lowId, dueOn: '2026-12-15', dueTime: '08:00', doseMg: 1,
    });
    const facts = await new GroupFeed(store).day(customer, '2026-12-14');
    expect(facts.map((fact) => fact.kind)).toEqual([
      'dose_confirmed', 'item_reconstituted', 'protocol_started', 'expiry', 'low_stock',
    ]);
    expect(facts.map((fact) => fact.refId)).toEqual([
      expect.any(String), itemId, protocolId, expiringId, lowId,
    ]);
    const low = facts.find((fact) => fact.kind === 'low_stock');
    expect(low?.detail).toBe('0.5');
    // A fact of another day never leaks into the day read.
    await seedProtocol('2026-12-13T09:00:00Z', 'Protocolo velho');
    await expect(new GroupFeed(store).day(customer, '2026-12-14')).resolves.toHaveLength(5);
  });

  it('reads the default off, validates the write, and stores the preference (001/FR-047)', async () => {
    const desk = preferences();
    await expect(desk.read(customer)).resolves.toEqual(defaultAlertPreference);
    await expect(desk.write(customer, {
      enabled: true, windowStart: '25:00', windowEnd: '22:00', leadMinutes: 0,
    })).resolves.toEqual({ status: 'refused', fields: ['windowStart', 'leadMinutes'] });
    await expect(desk.read(customer)).resolves.toEqual(defaultAlertPreference);
    const write = await desk.write(customer, {
      enabled: true, windowStart: '07:30', windowEnd: '21:00', leadMinutes: 30,
    });
    expect(write).toEqual({
      status: 'ok',
      preference: {
        enabled: true, windowStart: '07:30', windowEnd: '21:00', leadMinutes: 30,
      },
    });
    await expect(desk.read(customer)).resolves.toEqual({
      enabled: true, windowStart: '07:30', windowEnd: '21:00', leadMinutes: 30,
    });
  });

  it('registers, refreshes, and removes a device (002/FR-011)', async () => {
    const desk = preferences();
    await desk.register(customer, {
      endpoint: 'https://push.test/one', keys: { p256dh: 'p1', auth: 'a1' }, platform: 'web', at: now,
    });
    await desk.register(customer, {
      endpoint: 'https://push.test/one',
      keys: { p256dh: 'p2', auth: 'a2' },
      platform: 'web',
      at: new Date('2026-12-14T13:00:00Z'),
    });
    const devices = await desk.devices(customer);
    expect(devices).toHaveLength(1);
    expect(devices[0]?.invalidAt).toBeNull();
    await desk.remove(customer, devices[0]!.id);
    await expect(desk.devices(customer)).resolves.toHaveLength(0);
  });

  it('pushes only inside the window and only once per dose and account (AC-047.1)', async () => {
    await savePreference(true);
    await registerDevice('https://push.test/one');
    await seedDose({ dueOn: '2026-12-14', dueTime: '12:10', doseMg: 5 }); // window opened 11:55
    await seedDose({ dueOn: '2026-12-14', dueTime: '12:30', doseMg: 5 }); // window opens 12:15
    const first = await tick().run();
    expect(first).toMatchObject({ affected: 1, invalid: 0, skipped: 0 });
    expect(sent).toHaveLength(1);
    expect(sent[0]?.payload.body).not.toContain('5'); // generic payload: no health data
    const second = await tick().run();
    expect(second.affected).toBe(0); // the dose was already recorded for this account
    expect(sent).toHaveLength(1);
    // The later dose fires once its own window opens.
    now = new Date('2026-12-14T12:20:00Z');
    const third = await tick().run();
    expect(third.affected).toBe(1);
    expect(sent).toHaveLength(2);
  });

  it('sends nothing when alerts are off or the moment sits outside the window (AC-047.1)', async () => {
    await registerDevice('https://push.test/one');
    await seedDose({ dueOn: '2026-12-14', dueTime: '12:10', doseMg: 5 });
    expect((await tick().run()).affected).toBe(0); // never saved a preference: alerts off
    await savePreference(false);
    expect((await tick().run()).affected).toBe(0);
    await savePreference(true, '13:00', '14:00');
    const run = await tick().run();
    expect(run).toMatchObject({ affected: 0, skipped: 1 });
    expect(sent).toHaveLength(0);
  });

  it('marks a refused address invalid, keeps the others, and sweeps it 30 days later (002/FR-011)', async () => {
    await savePreference(true);
    const goneId = await registerDevice('https://push.test/gone', new Date('2026-12-14T09:00:00Z'));
    const liveId = await registerDevice('https://push.test/live', new Date('2026-12-14T10:00:00Z'));
    refused.add('https://push.test/gone');
    await seedDose({ dueOn: '2026-12-14', dueTime: '12:10', doseMg: 5 });
    const run = await tick().run();
    expect(run).toMatchObject({ affected: 1, invalid: 1 });
    expect(sent.map((entry) => entry.endpoint)).toEqual(['https://push.test/live']);
    const devices = await preferences().devices(customer);
    expect(devices.find((device) => device.id === goneId)?.invalidAt).toEqual(now);
    expect(devices.find((device) => device.id === liveId)?.invalidAt).toBeNull();
    // The invalid device no longer receives, the live one keeps receiving the next dose.
    await seedDose({ dueOn: '2026-12-14', dueTime: '12:40', doseMg: 5 });
    now = new Date('2026-12-14T12:30:00Z');
    expect((await tick().run()).affected).toBe(1);
    expect(sent).toHaveLength(2);
    // 29 days invalid: kept; 31 days invalid: swept.
    now = new Date('2027-01-12T12:00:00Z'); // 29 days later
    expect((await tick().run()).swept).toBe(0);
    now = new Date('2027-01-14T12:00:01Z'); // 31 days later
    expect((await tick().run()).swept).toBe(1);
    const remaining = await preferences().devices(customer);
    expect(remaining.map((device) => device.id)).toEqual([liveId]);
  });

  it('skips the delivery when no sender is configured and counts a throwing sender as failure', async () => {
    await savePreference(true);
    await registerDevice('https://push.test/one');
    await seedDose({ dueOn: '2026-12-14', dueTime: '12:10', doseMg: 5 });
    const silent = await tick(null).run();
    expect(silent).toMatchObject({ affected: 0, skipped: 1 });
    const throwing: PushSender = { send: () => Promise.reject(new Error('push down')) };
    const failed = await tick(throwing).run();
    expect(failed).toMatchObject({ affected: 0, failures: 1, invalid: 0 });
    // A failure records nothing: the next tick retries the same dose.
    expect((await tick().run()).affected).toBe(1);
  });
});
