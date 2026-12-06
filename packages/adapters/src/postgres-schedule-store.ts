import type {
  DoseDecision, DoseRecord, PlannedDose, ProtocolRecord, ProtocolState, ScheduleStore,
} from '@x-nurse/application';
import type { Sequelize, Transaction } from 'sequelize';
import { withGroup } from './group-access';
import UsageGuard from './usage-guard';

type ProtocolRow = {
  id: string;
  product_id: string;
  item_id: string;
  name: string;
  dose_mg: string | number;
  frequency: ProtocolRecord['frequency'];
  weekday: number | null;
  first_time: string;
  second_time: string | null;
  state: ProtocolState;
  started_on: string;
  ended_on: string | null;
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
};

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

const protocolSelect = `SELECT id, product_id, item_id, name, dose_mg, frequency, weekday,
    first_time, second_time, state, to_char(started_on, 'YYYY-MM-DD') AS started_on,
    to_char(ended_on, 'YYYY-MM-DD') AS ended_on
  FROM protocols WHERE product_id IS NOT NULL`;

const doseSelect = `SELECT d.id, d.protocol_id, d.item_id, p.name,
    to_char(d.due_on, 'YYYY-MM-DD') AS due_on, d.due_time, d.dose_mg, d.state, d.usage_log_id, d.origin
  FROM scheduled_doses d JOIN protocols p ON p.id = d.protocol_id`;

/**
 * Protocols and scheduled doses on Postgres. Every statement runs as app_customer with the
 * caller's group set; a confirmation and its usage entry commit in one transaction.
 */
export default class PostgresScheduleStore implements ScheduleStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  async protocols(groupId: string): Promise<ProtocolRecord[]> {
    const rows = await withGroup(this.#sequelize, groupId, (transaction) => this.#query(
      transaction,
      `${protocolSelect} ORDER BY created_at`,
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
      `${protocolSelect} AND id = :id`,
      { id },
    )) as ProtocolRow[];
    return rows[0] ? PostgresScheduleStore.#protocol(rows[0]) : null;
  }

  insertProtocol(groupId: string, row: ProtocolRecord): Promise<'created' | 'cycle_open'> {
    return withGroup(this.#sequelize, groupId, async (transaction) => {
      const inserted = await this.#query(
        transaction,
        `INSERT INTO protocols (id, group_id, kind, product_id, item_id, name, dose_mg, frequency,
           weekday, first_time, second_time, state, started_on)
         VALUES (:id, :groupId, 'explicit', :productId, :itemId, :name, :doseMg, :frequency,
           :weekday, :firstTime, :secondTime, :state, :startedOn)
         ON CONFLICT (group_id, product_id) WHERE state <> 'completed' AND product_id IS NOT NULL
         DO NOTHING RETURNING id`,
        {
          ...row,
          groupId,
          firstTime: row.times[0],
          secondTime: row.times[1] ?? null,
        },
      );
      return inserted.length === 1 ? 'created' : 'cycle_open';
    });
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
    return rows.map((row) => PostgresScheduleStore.#dose(row));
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
    return rows[0] ? PostgresScheduleStore.#dose(rows[0]) : null;
  }

  async closable(groupId: string, beforeDay: string): Promise<DoseRecord[]> {
    const rows = await withGroup(this.#sequelize, groupId, (transaction) => this.#query(
      transaction,
      `${doseSelect} WHERE d.state = 'pending' AND d.auto_closed_at IS NULL
         AND d.due_on < CAST(:beforeDay AS date)
       ORDER BY d.due_on, d.due_time, p.name`,
      { beforeDay },
    )) as DoseRow[];
    return rows.map((row) => PostgresScheduleStore.#dose(row));
  }

  async assumed(groupId: string, fromDay: string, beforeDay: string): Promise<DoseRecord[]> {
    const rows = await withGroup(this.#sequelize, groupId, (transaction) => this.#query(
      transaction,
      `${doseSelect} WHERE d.auto_closed_at IS NOT NULL
         AND d.due_on >= CAST(:fromDay AS date) AND d.due_on < CAST(:beforeDay AS date)
       ORDER BY d.due_on DESC, d.due_time, p.name`,
      { fromDay, beforeDay },
    )) as DoseRow[];
    return rows.map((row) => PostgresScheduleStore.#dose(row));
  }

  decide(groupId: string, id: string, decision: DoseDecision): Promise<boolean> {
    return UsageGuard.within(() => withGroup(this.#sequelize, groupId, async (transaction) => {
      if (decision.entry) {
        await this.#query(
          transaction,
          `INSERT INTO usage_logs (id, group_id, item_id, quantity, kind, occurred_at)
           VALUES (:id, :groupId, :itemId, :quantityMg, :kind, :at)`,
          { ...decision.entry, groupId },
        );
      }
      await this.#query(
        transaction,
        `UPDATE scheduled_doses SET state = :state, decided_at = :decidedAt,
           usage_log_id = :usageLogId, origin = :origin,
           auto_closed_at = CASE WHEN :autoClosed THEN :decidedAt ELSE auto_closed_at END
         WHERE id = :id`,
        {
          id,
          state: decision.state,
          decidedAt: decision.decidedAt,
          usageLogId: decision.entry?.id ?? null,
          origin: decision.origin,
          autoClosed: decision.autoClosed === true,
        },
      );
      if (decision.removeEntryId) {
        await this.#query(transaction, 'DELETE FROM usage_logs WHERE id = :entryId', {
          entryId: decision.removeEntryId,
        });
      }
    }));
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
      doseMg: Number(row.dose_mg),
      frequency: row.frequency,
      weekday: row.weekday,
      times: row.second_time ? [row.first_time, row.second_time] : [row.first_time],
      state: row.state,
      startedOn: row.started_on,
      endedOn: row.ended_on,
    };
  }

  static #dose(row: DoseRow): DoseRecord {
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
    };
  }
}
