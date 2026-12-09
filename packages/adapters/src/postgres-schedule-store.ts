import type {
  BatchWrite, DecideOutcome, DoseDecision, DoseRecord, PlannedDose, ProtocolPatch, ProtocolRecord,
  ProtocolState, ScheduleStore,
} from '@x-nurse/application';
import type { Sequelize, Transaction } from 'sequelize';
import HealthFieldVault from './health-field-vault';
import { withGroup } from './group-access';
import UsageGuard from './usage-guard';

type ProtocolRow = {
  id: string;
  product_id: string;
  item_id: string;
  name: string;
  dose_mg: string | number | null;
  frequency: ProtocolRecord['frequency'];
  weekday: number | null;
  weekdays: string | null;
  interval_days: number | null;
  first_time: string | null;
  second_time: string | null;
  state: ProtocolState;
  started_on: string;
  ended_on: string | null;
  member_id: string | null;
  member_email: string | null;
  kind: ProtocolRecord['kind'];
};

type DoseRow = {
  id: string;
  protocol_id: string;
  item_id: string;
  name: string;
  due_on: string;
  due_time: string;
  dose_mg: string | number;
  state: DoseRecord['state'];
  usage_log_id: string | null;
  origin: DoseRecord['origin'];
  note: string | null;
  batch_id: string | null;
  member_id: string | null;
};

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

const protocolSelect = `SELECT p.id, p.product_id, p.item_id, p.name, p.dose_mg, p.frequency,
    p.weekday, p.weekdays, p.interval_days, p.first_time, p.second_time, p.state, p.member_id, p.kind,
    COALESCE(a.email, mb.name) AS member_email,
    to_char(p.started_on, 'YYYY-MM-DD') AS started_on,
    to_char(p.ended_on, 'YYYY-MM-DD') AS ended_on
  FROM protocols p
  LEFT JOIN members mb ON mb.id = p.member_id
  LEFT JOIN accounts a ON a.id = mb.account_id
  WHERE p.product_id IS NOT NULL`;

const doseSelect = `SELECT d.id, d.protocol_id, d.item_id, p.name,
    to_char(d.due_on, 'YYYY-MM-DD') AS due_on, d.due_time, d.dose_mg, d.state, d.usage_log_id,
    d.note, d.batch_id, d.origin, p.member_id
  FROM scheduled_doses d JOIN protocols p ON p.id = d.protocol_id`;

/**
 * Protocols and scheduled doses on Postgres. Every statement runs as app_customer with the
 * caller's group set; a confirmation and its usage entry commit in one transaction. The free-text
 * dose note is a health field: sealed before it is written and opened after it is read
 * (002/T-114, 002/NFR-001); the column never holds plaintext.
 */
export default class PostgresScheduleStore implements ScheduleStore {
  readonly #sequelize: Sequelize;

  readonly #vault: HealthFieldVault;

  constructor(sequelize: Sequelize, vault: HealthFieldVault) {
    this.#sequelize = sequelize;
    this.#vault = vault;
  }

  async protocols(groupId: string): Promise<ProtocolRecord[]> {
    const rows = await withGroup(this.#sequelize, groupId, (transaction) => this.#query(
      transaction,
      `${protocolSelect} ORDER BY p.created_at`,
      {},
    )) as ProtocolRow[];
    return rows.map((row) => PostgresScheduleStore.#protocol(row));
  }

  async protocol(groupId: string, id: string): Promise<ProtocolRecord | null> {
    if (!uuid.test(id)) {
      return null;
    }
    const rows = await withGroup(this.#sequelize, groupId, (transaction) => this.#query(
      transaction,
      `${protocolSelect} AND p.id = :id`,
      { id },
    )) as ProtocolRow[];
    return rows[0] ? PostgresScheduleStore.#protocol(rows[0]) : null;
  }

  insertProtocol(groupId: string, row: ProtocolRecord): Promise<'created' | 'cycle_open'> {
    return withGroup(this.#sequelize, groupId, async (transaction) => {
      const inserted = await this.#query(
        transaction,
        `INSERT INTO protocols (id, group_id, kind, product_id, item_id, name, dose_mg, frequency,
           weekday, weekdays, interval_days, first_time, second_time, state, started_on, member_id)
         VALUES (:id, :groupId, :kind, :productId, :itemId, :name, :doseMg, :frequency,
           :weekday, :weekdaysText, :intervalDays, :firstTime, :secondTime, :state, :startedOn, :memberId)
         ON CONFLICT (group_id, product_id) WHERE state <> 'completed' AND product_id IS NOT NULL
         DO NOTHING RETURNING id`,
        {
          ...row,
          groupId,
          weekdaysText: row.weekdays.join(','),
          firstTime: row.times[0] ?? null,
          secondTime: row.times[1] ?? null,
        },
      );
      return inserted.length === 1 ? 'created' : 'cycle_open';
    });
  }

  linkItem(groupId: string, protocolId: string, itemId: string): Promise<boolean> {
    return withGroup(this.#sequelize, groupId, async (transaction) => {
      const updated = await this.#query(
        transaction,
        `UPDATE protocols SET item_id = :itemId
         WHERE id = :protocolId AND state <> 'completed'
         RETURNING id`,
        { protocolId, itemId },
      );
      return updated.length === 1;
    });
  }

  updateProtocol(groupId: string, id: string, patch: ProtocolPatch): Promise<boolean> {
    return withGroup(this.#sequelize, groupId, async (transaction) => {
      const updated = await this.#query(
        transaction,
        `UPDATE protocols SET dose_mg = :doseMg, frequency = :frequency, weekday = :weekday,
           weekdays = :weekdaysText, interval_days = :intervalDays,
           first_time = :firstTime, second_time = :secondTime
         WHERE id = :id AND state <> 'completed'
         RETURNING id`,
        {
          id,
          doseMg: patch.doseMg,
          frequency: patch.frequency,
          weekday: patch.weekday,
          weekdaysText: patch.weekdays.join(','),
          intervalDays: patch.intervalDays,
          firstTime: patch.times[0] ?? null,
          secondTime: patch.times[1] ?? null,
        },
      );
      return updated.length === 1;
    });
  }

  assignMember(groupId: string, id: string, memberId: string): Promise<boolean> {
    if (!uuid.test(id) || !uuid.test(memberId)) {
      return Promise.resolve(false);
    }
    return withGroup(this.#sequelize, groupId, async (transaction) => {
      const updated = await this.#query(
        transaction,
        `UPDATE protocols SET member_id = :memberId
         WHERE id = :id AND EXISTS (SELECT 1 FROM members WHERE id = :memberId)
         RETURNING id`,
        { id, memberId },
      );
      return updated.length === 1;
    });
  }

  async groupTimeZone(groupId: string): Promise<string | null> {
    const rows = await withGroup(this.#sequelize, groupId, (transaction) => this.#query(
      transaction,
      'SELECT time_zone FROM groups WHERE id = :groupId',
      { groupId },
    )) as { time_zone: string | null }[];
    return rows[0]?.time_zone ?? null;
  }

  async setProtocolState(
    groupId: string,
    id: string,
    state: ProtocolState,
    endedOn: string | null,
  ): Promise<void> {
    await withGroup(this.#sequelize, groupId, (transaction) => this.#query(
      transaction,
      'UPDATE protocols SET state = :state, ended_on = CAST(:endedOn AS date) WHERE id = :id',
      { id, state, endedOn },
    ));
  }

  deleteProtocol(groupId: string, id: string): Promise<boolean> {
    if (!uuid.test(id)) {
      return Promise.resolve(false);
    }
    return withGroup(this.#sequelize, groupId, async (transaction) => {
      const removed = await this.#query(
        transaction,
        'DELETE FROM protocols WHERE id = :id RETURNING id',
        { id },
      );
      return removed.length === 1;
    });
  }

  async dropPending(groupId: string, protocolId: string, fromDay: string): Promise<void> {
    await withGroup(this.#sequelize, groupId, (transaction) => this.#query(
      transaction,
      `DELETE FROM scheduled_doses
       WHERE protocol_id = :protocolId AND state = 'pending' AND due_on >= CAST(:fromDay AS date)`,
      { protocolId, fromDay },
    ));
  }

  async plan(groupId: string, doses: PlannedDose[]): Promise<void> {
    if (doses.length === 0) {
      return;
    }
    await withGroup(this.#sequelize, groupId, async (transaction) => {
      await doses.reduce(async (previous, dose) => {
        await previous;
        await this.#query(
          transaction,
          `INSERT INTO scheduled_doses (id, group_id, state, protocol_id, item_id, due_on, due_time,
             dose_mg)
           VALUES (:id, :groupId, 'pending', :protocolId, :itemId, :dueOn, :dueTime, :doseMg)
           ON CONFLICT (protocol_id, due_on, due_time) WHERE protocol_id IS NOT NULL DO NOTHING`,
          { ...dose, groupId },
        );
      }, Promise.resolve());
    });
  }

  async doses(groupId: string, day: string): Promise<DoseRecord[]> {
    const rows = await withGroup(this.#sequelize, groupId, (transaction) => this.#query(
      transaction,
      `${doseSelect} WHERE d.due_on = CAST(:day AS date) ORDER BY d.due_time, p.name`,
      { day },
    )) as DoseRow[];
    return rows.map((row) => this.#dose(row));
  }

  async dose(groupId: string, id: string): Promise<DoseRecord | null> {
    if (!uuid.test(id)) {
      return null;
    }
    const rows = await withGroup(this.#sequelize, groupId, (transaction) => this.#query(
      transaction,
      `${doseSelect} WHERE d.id = :id`,
      { id },
    )) as DoseRow[];
    return rows[0] ? this.#dose(rows[0]) : null;
  }

  async closable(groupId: string, beforeDay: string): Promise<DoseRecord[]> {
    const rows = await withGroup(this.#sequelize, groupId, (transaction) => this.#query(
      transaction,
      `${doseSelect} WHERE d.state = 'pending' AND d.auto_closed_at IS NULL
         AND d.due_on < CAST(:beforeDay AS date)
       ORDER BY d.due_on, d.due_time, p.name`,
      { beforeDay },
    )) as DoseRow[];
    return rows.map((row) => this.#dose(row));
  }

  async assumed(groupId: string, fromDay: string, beforeDay: string): Promise<DoseRecord[]> {
    const rows = await withGroup(this.#sequelize, groupId, (transaction) => this.#query(
      transaction,
      `${doseSelect} WHERE d.auto_closed_at IS NOT NULL
         AND d.due_on >= CAST(:fromDay AS date) AND d.due_on < CAST(:beforeDay AS date)
       ORDER BY d.due_on DESC, d.due_time, p.name`,
      { fromDay, beforeDay },
    )) as DoseRow[];
    return rows.map((row) => this.#dose(row));
  }

  updateDose(groupId: string, id: string, doseMg: number, note: string | null): Promise<boolean> {
    return withGroup(this.#sequelize, groupId, async (transaction) => {
      const updated = await this.#query(
        transaction,
        `UPDATE scheduled_doses SET dose_mg = :doseMg, note = :note
         WHERE id = :id AND state = 'pending'
         RETURNING id`,
        { id, doseMg, note: note === null ? null : this.#vault.seal(note) },
      );
      return updated.length === 1;
    });
  }

  /**
   * Claims the covered doses before writing entries: the UPDATE that expects 'pending'
   * serializes against a concurrent confirm, assume-close, or second batch on the same
   * dose (its row lock holds to commit), and a claim that no longer matches throws, so
   * the whole batch — claims included — rolls back as 'stale' and the sum is never
   * deducted twice for one dose (001/AC-020.2). The entries insert then runs under the
   * item lock of the usage_within_total trigger; a refusal there rolls everything back
   * as 'over_remaining'.
   */
  async recordBatch(groupId: string, write: BatchWrite): Promise<DecideOutcome> {
    const doseIds = [...new Set(write.confirmDoseIds)];
    let stale = false;
    let within: boolean;
    try {
      const work = withGroup(
        this.#sequelize,
        groupId,
        async (transaction) => {
          if (doseIds.length > 0) {
            const claimed = await this.#query(
              transaction,
              `UPDATE scheduled_doses SET state = 'taken', decided_at = :decidedAt, batch_id = :batchId
               WHERE id IN (:doseIds) AND state = 'pending'
               RETURNING id`,
              { doseIds, decidedAt: write.decidedAt, batchId: write.entries[0]?.batchId ?? null },
            );
            if (claimed.length !== doseIds.length) {
              stale = true;
              throw new Error('stale_batch_claim');
            }
          }
          await write.entries.reduce(async (previous, entry) => {
            await previous;
            await this.#query(
              transaction,
              `INSERT INTO usage_logs (id, group_id, item_id, quantity, kind, occurred_at, batch_id)
               VALUES (:id, :groupId, :itemId, :quantityMg, 'ad_hoc', :at, :batchId)`,
              { ...entry, groupId },
            );
          }, Promise.resolve());
        },
      );
      within = await UsageGuard.within(() => work);
    } catch (error) {
      if (!stale || (error as Error).message !== 'stale_batch_claim') {
        throw error;
      }
      return 'stale';
    }
    return within ? 'saved' : 'over_remaining';
  }

  /**
   * Writes a decision only over the state it expects: a pending dose for confirm, reject, or an
   * assume-mode close, a decided dose for undo. A dose that changed since it was read (two tabs,
   * or a close racing a confirmation) is left alone and answers 'stale', so no second usage entry
   * is written. The row lock of the UPDATE serializes concurrent decisions on one dose.
   */
  async decide(groupId: string, id: string, decision: DoseDecision): Promise<DecideOutcome> {
    let stale = false;
    const within = await UsageGuard.within(() => withGroup(
      this.#sequelize,
      groupId,
      async (transaction) => {
        const updated = await this.#query(
          transaction,
          `UPDATE scheduled_doses SET state = :state, decided_at = :decidedAt,
             usage_log_id = :usageLogId, batch_id = :batchId, origin = :origin,
             auto_closed_at = CASE WHEN :autoClosed THEN :decidedAt ELSE auto_closed_at END
           WHERE id = :id
             AND CASE WHEN :state = 'pending' THEN state <> 'pending' ELSE state = 'pending' END
             AND (NOT :autoClosed OR auto_closed_at IS NULL)
           RETURNING id`,
          {
            id,
            state: decision.state,
            decidedAt: decision.decidedAt,
            usageLogId: decision.entry?.id ?? null,
            batchId: null,
            origin: decision.origin,
            autoClosed: decision.autoClosed === true,
          },
        );
        if (updated.length === 0) {
          stale = true;
          return;
        }
        if (decision.entry) {
          await this.#query(
            transaction,
            `INSERT INTO usage_logs (id, group_id, item_id, quantity, kind, occurred_at)
             VALUES (:id, :groupId, :itemId, :quantityMg, :kind, :at)`,
            { ...decision.entry, groupId },
          );
        }
        if (decision.removeEntryId) {
          await this.#query(transaction, 'DELETE FROM usage_logs WHERE id = :entryId', {
            entryId: decision.removeEntryId,
          });
        }
        if (decision.removeBatchId) {
          await this.#query(transaction, 'DELETE FROM usage_logs WHERE batch_id = :batchId', {
            batchId: decision.removeBatchId,
          });
        }
      },
    ));
    if (!within) {
      return 'over_remaining';
    }
    return stale ? 'stale' : 'saved';
  }

  async #query(
    transaction: Transaction,
    sql: string,
    replacements: Record<string, unknown>,
  ): Promise<unknown[]> {
    const [rows] = await this.#sequelize.query(sql, { replacements, transaction });
    return rows as unknown[];
  }

  static #protocol(row: ProtocolRow): ProtocolRecord {
    return {
      id: row.id,
      productId: row.product_id,
      itemId: row.item_id,
      name: row.name,
      doseMg: row.dose_mg === null ? null : Number(row.dose_mg),
      frequency: row.frequency,
      weekday: row.weekday,
      weekdays: PostgresScheduleStore.#weekdays(row),
      intervalDays: row.interval_days,
      times: [row.first_time, row.second_time].filter((time): time is string => time !== null),
      state: row.state,
      startedOn: row.started_on,
      endedOn: row.ended_on,
      memberId: row.member_id,
      memberEmail: row.member_email,
      kind: row.kind,
    };
  }

  static #weekdays(row: ProtocolRow): number[] {
    const parsed = (row.weekdays ?? '').split(',').flatMap((part) => {
      if (part === '') {
        return [];
      }
      const day = Number(part);
      return Number.isInteger(day) && day >= 0 && day <= 6 ? [day] : [];
    });
    if (parsed.length > 0) {
      return parsed;
    }
    return row.weekday === null ? [] : [row.weekday];
  }

  #dose(row: DoseRow): DoseRecord {
    return {
      id: row.id,
      protocolId: row.protocol_id,
      itemId: row.item_id,
      name: row.name,
      dueOn: row.due_on,
      dueTime: row.due_time,
      doseMg: Number(row.dose_mg),
      state: row.state,
      usageLogId: row.usage_log_id,
      origin: row.origin,
      // A non-null column always carries the sealed envelope; anything else is data corruption
      // and fails closed instead of surfacing bytes the caller must never see (002/T-114).
      note: row.note === null ? null : this.#vault.open(row.note),
      batchId: row.batch_id,
      memberId: row.member_id,
    };
  }
}
