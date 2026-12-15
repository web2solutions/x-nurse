import type {
  ActiveDevice,
  AlertsStore,
  CustomerContext,
  DeviceAlertJobStore,
  DeviceView,
  DueDose,
  EnabledPreference,
  FeedSource,
  NewDevice,
} from '@x-nurse/application';
import type { AlertPreference } from '@x-nurse/domain';
import type { Sequelize, Transaction } from 'sequelize';
import { withAccount, withGroup } from './group-access';

type PreferenceRow = {
  account_id: string;
  group_id: string;
  enabled: boolean;
  window_start: string;
  window_end: string;
  lead_minutes: number;
  time_zone?: string;
};

type DeviceRow = {
  id: string;
  account_id: string;
  endpoint: string;
  keys: { p256dh: string; auth: string };
  platform: string;
  created_at: Date | string;
  last_seen_at: Date | string;
  invalid_at: Date | string | null;
};

/**
 * Alert preferences, device registrations, the group feed source, and the device-alerts job
 * on Postgres (001/FR-025, FR-047; 002/FR-011; XNU-62). Customer methods run as app_customer
 * scoped to the caller's account and group; job methods run as app_job with no group set,
 * through the job policies of the device-alerts migration — never through the customer ones.
 */
export default class PostgresAlertsStore implements AlertsStore, DeviceAlertJobStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  /** The account's saved preference; null when the account never saved one (alerts off). */
  async preference(customer: CustomerContext): Promise<AlertPreference | null> {
    const rows = await withAccount(this.#sequelize, customer.accountId, async (transaction) => (
      await this.#sequelize.query(
        `SELECT account_id, group_id, enabled, window_start, window_end, lead_minutes
           FROM alert_preferences WHERE account_id = :accountId`,
        { replacements: { accountId: customer.accountId }, transaction },
      )
    )[0] as PreferenceRow[]);
    const row = rows[0];
    return row ? PostgresAlertsStore.#preference(row) : null;
  }

  async savePreference(customer: CustomerContext, preference: AlertPreference): Promise<void> {
    await withAccount(this.#sequelize, customer.accountId, (transaction) => this.#sequelize.query(
      `INSERT INTO alert_preferences
         (account_id, group_id, enabled, window_start, window_end, lead_minutes, updated_at)
       VALUES
         (:accountId, :groupId, :enabled, :windowStart, :windowEnd, :leadMinutes, now())
       ON CONFLICT (account_id) DO UPDATE SET
         enabled = EXCLUDED.enabled, window_start = EXCLUDED.window_start,
         window_end = EXCLUDED.window_end, lead_minutes = EXCLUDED.lead_minutes,
         updated_at = now()`,
      {
        replacements: {
          accountId: customer.accountId,
          groupId: customer.groupId,
          enabled: preference.enabled,
          windowStart: preference.windowStart,
          windowEnd: preference.windowEnd,
          leadMinutes: preference.leadMinutes,
        },
        transaction,
      },
    ));
  }

  async devices(customer: CustomerContext): Promise<DeviceView[]> {
    const rows = await withAccount(this.#sequelize, customer.accountId, async (transaction) => (
      await this.#sequelize.query(
        `SELECT id, account_id, endpoint, keys, platform, created_at, last_seen_at, invalid_at
           FROM device_registrations WHERE account_id = :accountId ORDER BY created_at`,
        { replacements: { accountId: customer.accountId }, transaction },
      )
    )[0] as DeviceRow[]);
    return rows.map((row) => ({
      id: row.id,
      platform: row.platform,
      createdAt: new Date(row.created_at),
      lastSeenAt: new Date(row.last_seen_at),
      invalidAt: row.invalid_at === null ? null : new Date(row.invalid_at),
    }));
  }

  /** A re-registration of the same endpoint refreshes keys and clears the invalid mark. */
  async registerDevice(customer: CustomerContext, device: NewDevice): Promise<void> {
    await withAccount(this.#sequelize, customer.accountId, (transaction) => this.#sequelize.query(
      `INSERT INTO device_registrations
         (id, account_id, group_id, endpoint, keys, platform, created_at, last_seen_at)
       VALUES
         (:id, :accountId, :groupId, :endpoint, :keys, :platform, :at, :at)
       ON CONFLICT (account_id, endpoint) DO UPDATE SET
         keys = EXCLUDED.keys, platform = EXCLUDED.platform,
         last_seen_at = EXCLUDED.last_seen_at, invalid_at = NULL`,
      {
        replacements: {
          id: device.id,
          accountId: customer.accountId,
          groupId: customer.groupId,
          endpoint: device.endpoint,
          keys: JSON.stringify(device.keys),
          platform: device.platform,
          at: device.at,
        },
        transaction,
      },
    ));
  }

  async removeDevice(customer: CustomerContext, deviceId: string): Promise<void> {
    await withAccount(this.#sequelize, customer.accountId, (transaction) => this.#sequelize.query(
      'DELETE FROM device_registrations WHERE id = :deviceId AND account_id = :accountId',
      { replacements: { deviceId, accountId: customer.accountId }, transaction },
    ));
  }

  /** The raw group facts of one local day; the use case derives the feed rows (001/FR-025). */
  async feedSource(groupId: string, day: string, timeZone: string): Promise<FeedSource> {
    return withGroup(this.#sequelize, groupId, async (transaction) => {
      const onDay = '(created_at AT TIME ZONE :timeZone)::date = CAST(:day AS date)';
      const replacements = { day, timeZone };
      const protocolsStarted = await this.#query(transaction, `
        SELECT id, COALESCE(name, '') AS name, created_at AS at
          FROM protocols WHERE ${onDay}`, replacements);
      const dosesConfirmed = await this.#query(transaction, `
        SELECT d.id, COALESCE(p.name, '') AS name, d.dose_mg, d.decided_at AS at
          FROM scheduled_doses d LEFT JOIN protocols p ON p.id = d.protocol_id
         WHERE d.state = 'taken' AND d.decided_at IS NOT NULL
           AND (d.decided_at AT TIME ZONE :timeZone)::date = CAST(:day AS date)`, replacements);
      const itemsReconstituted = await this.#query(transaction, `
        SELECT i.id, i.product_name AS name, u.occurred_at AS at
          FROM usage_logs u JOIN inventory_items i ON i.id = u.item_id
         WHERE u.kind = 'reconstitution'
           AND (u.occurred_at AT TIME ZONE :timeZone)::date = CAST(:day AS date)`, replacements);
      const itemsExpiring = await this.#query(transaction, `
        SELECT id, product_name AS name, to_char(expires_on, 'YYYY-MM-DD') AS expires_on
          FROM inventory_items
         WHERE expires_on = CAST(:day AS date) AND state IN ('sealed', 'in_use')`, replacements);
      const itemsLow = await this.#query(transaction, `
        SELECT i.id, i.product_name AS name,
               i.total_mg - COALESCE((SELECT sum(u.quantity) FROM usage_logs u
                 WHERE u.item_id = i.id AND u.group_id = i.group_id), 0) AS remaining_mg
          FROM inventory_items i
         WHERE i.state IN ('sealed', 'in_use')
           AND EXISTS (SELECT 1 FROM scheduled_doses d
                        LEFT JOIN protocols p ON p.id = d.protocol_id
                       WHERE d.state = 'pending' AND d.group_id = i.group_id
                         AND COALESCE(d.item_id, p.item_id) = i.id
                         AND d.dose_mg > i.total_mg - COALESCE((SELECT sum(u.quantity)
                           FROM usage_logs u WHERE u.item_id = i.id AND u.group_id = i.group_id), 0))
           AND i.total_mg > COALESCE((SELECT sum(u.quantity) FROM usage_logs u
             WHERE u.item_id = i.id AND u.group_id = i.group_id), 0)`, replacements);
      return {
        protocolsStarted: (protocolsStarted as { id: string; name: string; at: Date | string }[])
          .map((row) => ({ id: row.id, name: row.name, createdAt: new Date(row.at) })),
        dosesConfirmed: (dosesConfirmed as {
          id: string; name: string; dose_mg: number | string; at: Date | string;
        }[]).map((row) => ({
          id: row.id, name: row.name, doseMg: Number(row.dose_mg), decidedAt: new Date(row.at),
        })),
        itemsReconstituted: (itemsReconstituted as {
          id: string; name: string; at: Date | string;
        }[]).map((row) => ({ id: row.id, name: row.name, at: new Date(row.at) })),
        itemsExpiring: (itemsExpiring as { id: string; name: string; expires_on: string }[])
          .map((row) => ({ id: row.id, name: row.name, expiresOn: row.expires_on })),
        itemsLow: (itemsLow as { id: string; name: string; remaining_mg: number | string }[])
          .map((row) => ({ id: row.id, name: row.name, remainingMg: Number(row.remaining_mg) })),
      };
    });
  }

  /** Every account with alerts on, with the group's zone — the schedule lives in it (T-112). */
  async enabledPreferences(): Promise<EnabledPreference[]> {
    const rows = await this.#asJob(async (transaction) => (
      await this.#sequelize.query(
        `SELECT p.account_id, p.group_id, p.enabled, p.window_start, p.window_end,
                p.lead_minutes, g.time_zone
           FROM alert_preferences p JOIN groups g ON g.id = p.group_id
          WHERE p.enabled`,
        { transaction },
      )
    )[0] as PreferenceRow[]);
    return rows.map((row) => ({
      ...PostgresAlertsStore.#preference(row),
      accountId: row.account_id,
      groupId: row.group_id,
      timeZone: row.time_zone ?? 'UTC',
    }));
  }

  /** The group's pending doses due on one of the given local days. */
  async pendingDoses(groupId: string, days: string[]): Promise<DueDose[]> {
    if (days.length === 0) return [];
    const rows = await this.#asJob(async (transaction) => (
      await this.#sequelize.query(
        `SELECT id, group_id, to_char(due_on, 'YYYY-MM-DD') AS due_on, due_time, dose_mg
           FROM scheduled_doses
          WHERE state = 'pending' AND group_id = :groupId AND due_on IN (:days)`,
        { replacements: { groupId, days }, transaction },
      )
    )[0] as {
      id: string; group_id: string; due_on: string; due_time: string; dose_mg: number | string;
    }[]);
    return rows.map((row) => ({
      id: row.id,
      groupId: row.group_id,
      dueOn: row.due_on,
      dueTime: row.due_time,
      doseMg: Number(row.dose_mg),
    }));
  }

  async activeDevices(accountId: string): Promise<ActiveDevice[]> {
    const rows = await this.#asJob(async (transaction) => (
      await this.#sequelize.query(
        `SELECT id, account_id, endpoint, keys, platform FROM device_registrations
          WHERE account_id = :accountId AND invalid_at IS NULL`,
        { replacements: { accountId }, transaction },
      )
    )[0] as DeviceRow[]);
    return rows.map((row) => ({
      id: row.id,
      accountId: row.account_id,
      endpoint: row.endpoint,
      keys: typeof row.keys === 'string' ? JSON.parse(row.keys) as { p256dh: string; auth: string } : row.keys,
      platform: row.platform,
    }));
  }

  async sentDoseIds(accountId: string, doseIds: string[]): Promise<string[]> {
    if (doseIds.length === 0) return [];
    const rows = await this.#asJob(async (transaction) => (
      await this.#sequelize.query(
        `SELECT dose_id FROM device_alert_sends
          WHERE account_id = :accountId AND dose_id IN (:doseIds)`,
        { replacements: { accountId, doseIds }, transaction },
      )
    )[0] as { dose_id: string }[]);
    return rows.map((row) => row.dose_id);
  }

  /** One row per dose and account; a repeated tick inserts nothing (ON CONFLICT). */
  async recordSend(doseId: string, accountId: string, groupId: string, at: Date): Promise<void> {
    await this.#asJob((transaction) => this.#sequelize.query(
      `INSERT INTO device_alert_sends (dose_id, account_id, group_id, sent_at)
       VALUES (:doseId, :accountId, :groupId, :at)
       ON CONFLICT (dose_id, account_id) DO NOTHING`,
      {
        replacements: {
          doseId, accountId, groupId, at,
        },
        transaction,
      },
    ));
  }

  /** The push service refused the address; the sweep deletes it 30 days later (002/FR-011). */
  async markInvalid(deviceId: string, at: Date): Promise<void> {
    await this.#asJob((transaction) => this.#sequelize.query(
      'UPDATE device_registrations SET invalid_at = :at WHERE id = :deviceId',
      { replacements: { deviceId, at }, transaction },
    ));
  }

  /** Deletes registrations invalid for 30+ days (decision 0019); answers how many. */
  async sweepInvalid(before: Date): Promise<number> {
    const [, metadata] = await this.#asJob((transaction) => this.#sequelize.query(
      'DELETE FROM device_registrations WHERE invalid_at < :before',
      { replacements: { before }, transaction },
    ));
    return (metadata as { rowCount?: number } | undefined)?.rowCount ?? 0;
  }

  static #preference(row: PreferenceRow): AlertPreference {
    return {
      enabled: row.enabled,
      windowStart: row.window_start,
      windowEnd: row.window_end,
      leadMinutes: Number(row.lead_minutes),
    };
  }

  async #query(
    transaction: Transaction,
    sql: string,
    replacements: Record<string, string>,
  ): Promise<unknown[]> {
    const [rows] = await this.#sequelize.query(sql, { replacements, transaction });
    return rows as unknown[];
  }

  async #asJob<T>(work: (transaction: Transaction) => Promise<T>): Promise<T> {
    return this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_job', { transaction });
      return work(transaction);
    });
  }
}
