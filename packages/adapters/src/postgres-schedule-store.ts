import type {
  AdjustmentRecord, AdjustmentWrite, BatchWrite, CombinedInjectionWrite, DecideOutcome,
  DoseCounts, DoseDecision, DoseRecord, NewRoutineWindow, PlannedDose, ProtocolDetailPatch,
  ProtocolPatch, ProtocolRecord, ProtocolState, RoutineWindowRecord, RoutineWindowStore,
  ScheduleStore,
} from '@x-nurse/application';
import type { Sequelize, Transaction } from 'sequelize';
import { BackendError } from '@x-nurse/domain';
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
  description: string;
  notes: string | null;
  planned_end: string | null;
  window_id: string | null;
  /** Selected as text so both the pg driver and the PGlite test shim hand back the same shape. */
  phases: string | null;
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
  window_id: string | null;
  injection_group_id: string | null;
};

type WindowRow = {
  id: string;
  member_id: string | null;
  name: string;
  starts_at: string;
  ends_at: string;
  position: number;
};

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

const protocolSelect = `SELECT p.id, p.product_id, p.item_id, p.name, p.dose_mg, p.frequency,
    p.weekday, p.weekdays, p.interval_days, p.first_time, p.second_time, p.state, p.member_id, p.kind,
    p.description, p.notes, p.window_id, p.phases::text AS phases,
    COALESCE(a.email, mb.name) AS member_email,
    to_char(p.started_on, 'YYYY-MM-DD') AS started_on,
    to_char(p.ended_on, 'YYYY-MM-DD') AS ended_on,
    to_char(p.planned_end, 'YYYY-MM-DD') AS planned_end
  FROM protocols p
  LEFT JOIN members mb ON mb.id = p.member_id
  LEFT JOIN accounts a ON a.id = mb.account_id
  WHERE p.product_id IS NOT NULL`;

const doseSelect = `SELECT d.id, d.protocol_id, d.item_id, p.name,
    to_char(d.due_on, 'YYYY-MM-DD') AS due_on, d.due_time, d.dose_mg, d.state, d.usage_log_id,
    d.note, d.batch_id, d.origin, p.member_id, d.window_id, u.injection_group_id
  FROM scheduled_doses d JOIN protocols p ON p.id = d.protocol_id
  LEFT JOIN usage_logs u ON u.id = d.usage_log_id`;

/**
 * Protocols and scheduled doses on Postgres. Every statement runs as app_customer with the
 * caller's group set; a confirmation and its usage entry commit in one transaction. The free-text
 * dose note is a health field: sealed before it is written and opened after it is read
 * (002/T-114, 002/NFR-001); the column never holds plaintext.
 */
export default class PostgresScheduleStore implements ScheduleStore, RoutineWindowStore {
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
    return rows.map((row) => this.#protocol(row));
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
    return rows[0] ? this.#protocol(rows[0]) : null;
  }

  insertProtocol(groupId: string, row: ProtocolRecord): Promise<'created' | 'cycle_open'> {
    return withGroup(this.#sequelize, groupId, async (transaction) => {
      const inserted = await this.#query(
        transaction,
        `INSERT INTO protocols (id, group_id, kind, product_id, item_id, name, dose_mg, frequency,
           weekday, weekdays, interval_days, first_time, second_time, state, started_on, member_id,
           window_id, phases)
         VALUES (:id, :groupId, :kind, :productId, :itemId, :name, :doseMg, :frequency,
           :weekday, :weekdaysText, :intervalDays, :firstTime, :secondTime, :state, :startedOn,
           :memberId, :windowId, CAST(:phases AS jsonb))
         ON CONFLICT (group_id, product_id, member_id)
           WHERE state <> 'completed' AND product_id IS NOT NULL
         DO NOTHING RETURNING id`,
        {
          ...row,
          groupId,
          weekdaysText: row.weekdays.join(','),
          firstTime: row.times[0] ?? null,
          secondTime: row.times[1] ?? null,
          phases: JSON.stringify(row.phases),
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
           first_time = :firstTime, second_time = :secondTime, window_id = :windowId,
           phases = CAST(:phases AS jsonb)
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
          windowId: patch.windowId,
          phases: JSON.stringify(patch.phases),
        },
      );
      return updated.length === 1;
    });
  }

  /** 012/FR-001: the detail fields; the notes are sealed like the dose notes (002/T-114). */
  updateProtocolDetail(groupId: string, id: string, patch: ProtocolDetailPatch): Promise<boolean> {
    return withGroup(this.#sequelize, groupId, async (transaction) => {
      const updated = await this.#query(
        transaction,
        `UPDATE protocols SET description = :description, notes = :notes,
           planned_end = CAST(:plannedEnd AS date)
         WHERE id = :id AND state <> 'completed'
         RETURNING id`,
        {
          id,
          description: patch.description,
          notes: patch.notes === null ? null : this.#vault.seal(patch.notes),
          plannedEnd: patch.plannedEnd,
        },
      );
      return updated.length === 1;
    });
  }

  /** 012/FR-004: the immutable adjustment; its note is sealed too. */
  async insertAdjustment(groupId: string, row: AdjustmentWrite): Promise<void> {
    await withGroup(this.#sequelize, groupId, (transaction) => this.#query(
      transaction,
      `INSERT INTO dose_adjustments (id, group_id, protocol_id, previous_dose_mg, new_dose_mg,
         previous_frequency, new_frequency, reason, note, effective_on)
       VALUES (:id, :groupId, :protocolId, :previousDoseMg, :newDoseMg,
         :previousFrequency, :newFrequency, :reason, :note, CAST(:effectiveOn AS date))`,
      {
        ...row,
        groupId,
        note: row.note === null ? null : this.#vault.seal(row.note),
      },
    ));
  }

  async adjustments(groupId: string, protocolId: string): Promise<AdjustmentRecord[]> {
    const rows = await withGroup(this.#sequelize, groupId, (transaction) => this.#query(
      transaction,
      `SELECT id, protocol_id, previous_dose_mg, new_dose_mg, previous_frequency, new_frequency,
         reason, note, to_char(effective_on, 'YYYY-MM-DD') AS effective_on, created_at
       FROM dose_adjustments WHERE protocol_id = :protocolId
       ORDER BY created_at DESC`,
      { protocolId },
    )) as {
      id: string; protocol_id: string; previous_dose_mg: string | number | null;
      new_dose_mg: string | number | null; previous_frequency: string | null;
      new_frequency: string | null; reason: AdjustmentRecord['reason'];
      note: string | null; effective_on: string; created_at: Date;
    }[];
    return rows.map((row) => ({
      id: row.id,
      protocolId: row.protocol_id,
      previousDoseMg: row.previous_dose_mg === null ? null : Number(row.previous_dose_mg),
      newDoseMg: row.new_dose_mg === null ? null : Number(row.new_dose_mg),
      previousFrequency: row.previous_frequency,
      newFrequency: row.new_frequency,
      reason: row.reason,
      note: row.note === null ? null : this.#vault.open(row.note),
      effectiveOn: row.effective_on,
      createdAt: row.created_at,
    }));
  }

  /** 012/FR-003: scheduled counts of the window; skipped means rejected. */
  async doseCounts(
    groupId: string,
    protocolId: string,
    fromDay: string,
    toDay: string,
  ): Promise<DoseCounts> {
    const rows = await withGroup(this.#sequelize, groupId, (transaction) => this.#query(
      transaction,
      `SELECT count(*) AS scheduled,
         count(*) FILTER (WHERE state = 'taken') AS taken,
         count(*) FILTER (WHERE state = 'rejected') AS skipped
       FROM scheduled_doses
       WHERE protocol_id = :protocolId
         AND due_on >= CAST(:fromDay AS date) AND due_on <= CAST(:toDay AS date)`,
      { protocolId, fromDay, toDay },
    )) as { scheduled: string; taken: string; skipped: string }[];
    const row = rows[0]!;
    return {
      scheduled: Number(row.scheduled),
      taken: Number(row.taken),
      skipped: Number(row.skipped),
    };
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
           AND NOT EXISTS (
             SELECT 1 FROM protocols blocked
             WHERE blocked.group_id = protocols.group_id
               AND blocked.product_id = protocols.product_id
               AND blocked.member_id = :memberId
               AND blocked.state <> 'completed'
               AND blocked.id <> :id
           )
         RETURNING id`,
        { id, memberId },
      );
      return updated.length === 1;
    });
  }

  async isMember(groupId: string, memberId: string): Promise<boolean> {
    if (!uuid.test(memberId)) {
      return false;
    }
    const rows = await withGroup(this.#sequelize, groupId, (transaction) => this.#query(
      transaction,
      'SELECT 1 FROM members WHERE id = :memberId AND group_id = :groupId',
      { memberId, groupId },
    )) as unknown[];
    return rows.length === 1;
  }

  async hasOpenCycle(
    groupId: string,
    productId: string,
    memberId: string,
    exceptProtocolId: string | null,
  ): Promise<boolean> {
    const rows = await withGroup(this.#sequelize, groupId, (transaction) => this.#query(
      transaction,
      `SELECT 1 FROM protocols
       WHERE group_id = :groupId AND product_id = :productId AND member_id = :memberId
         AND state <> 'completed' AND (:exceptProtocolId::uuid IS NULL OR id <> :exceptProtocolId)
       LIMIT 1`,
      {
        groupId, productId, memberId, exceptProtocolId,
      },
    )) as unknown[];
    return rows.length === 1;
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
             dose_mg, window_id)
           VALUES (:id, :groupId, 'pending', :protocolId, :itemId, :dueOn, :dueTime, :doseMg,
             :windowId)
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

  /** 001/FR-038: today's pending doses whose routine window already ended at the local time. */
  async closableToday(groupId: string, day: string, localTime: string): Promise<DoseRecord[]> {
    const rows = await withGroup(this.#sequelize, groupId, (transaction) => this.#query(
      transaction,
      `${doseSelect} JOIN routine_windows w ON w.id = d.window_id
       WHERE d.state = 'pending' AND d.auto_closed_at IS NULL AND d.due_on = CAST(:day AS date)
         AND w.ends_at <= :localTime AND w.ends_at <> '24:00'
       ORDER BY d.due_time, p.name`,
      { day, localTime },
    )) as DoseRow[];
    return rows.map((row) => this.#dose(row));
  }

  async allWindows(groupId: string): Promise<RoutineWindowRecord[]> {
    const rows = await withGroup(this.#sequelize, groupId, (transaction) => this.#query(
      transaction,
      `SELECT id, member_id, name, starts_at, ends_at, position
       FROM routine_windows ORDER BY member_id NULLS FIRST, position`,
      {},
    )) as WindowRow[];
    return rows.map((row) => ({
      id: row.id,
      memberId: row.member_id,
      name: row.name,
      startsAt: row.starts_at,
      endsAt: row.ends_at,
      position: row.position,
    }));
  }

  /** 001/FR-038: one scope is replaced whole, so a shorter set also deletes (AC-038.3). */
  async replaceWindows(
    groupId: string,
    memberId: string | null,
    windows: NewRoutineWindow[],
  ): Promise<void> {
    await withGroup(this.#sequelize, groupId, async (transaction) => {
      await this.#query(
        transaction,
        `DELETE FROM routine_windows
         WHERE CASE WHEN :memberId IS NULL THEN member_id IS NULL ELSE member_id = :memberId END`,
        { memberId },
      );
      await windows.reduce(async (previous, window, position) => {
        await previous;
        await this.#query(
          transaction,
          `INSERT INTO routine_windows (group_id, member_id, name, starts_at, ends_at, position)
           VALUES (:groupId, :memberId, :name, :startsAt, :endsAt, :position)`,
          {
            groupId, memberId, ...window, position,
          },
        );
      }, Promise.resolve());
    });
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
              throw new BackendError('conflict', 'stale_batch_claim', 'stale_batch_claim');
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
      if (!stale || !(error instanceof BackendError && error.code === 'stale_batch_claim')) {
        throw error;
      }
      // Expected: another request took the dose first.
      return 'stale';
    }
    return within ? 'saved' : 'over_remaining';
  }

  /**
   * Claims each dose of the shot before writing anything: the UPDATE that expects 'pending'
   * serializes against a concurrent decision on the same dose, and a claim that no longer
   * matches throws, so the whole shot — claims included — rolls back as 'stale' and one product
   * is never deducted without the others (001/FR-039, AC-039.1). The group's row and the
   * entries then write under the item lock of the usage_within_total trigger; a refusal there
   * rolls everything back as 'over_remaining'. The shot's note is sealed like the dose notes
   * (002/NFR-001).
   */
  async decideCombined(groupId: string, write: CombinedInjectionWrite): Promise<DecideOutcome> {
    let stale = false;
    let within: boolean;
    try {
      const work = withGroup(
        this.#sequelize,
        groupId,
        async (transaction) => {
          await write.doses.reduce(async (previous, dose) => {
            await previous;
            const claimed = await this.#query(
              transaction,
              `UPDATE scheduled_doses SET state = 'taken', decided_at = :decidedAt,
                 usage_log_id = :entryId
               WHERE id = :doseId AND state = 'pending'
               RETURNING id`,
              { doseId: dose.doseId, decidedAt: write.decidedAt, entryId: dose.entry.id },
            );
            if (claimed.length === 0) {
              stale = true;
              throw new BackendError('conflict', 'stale_combined_claim', 'stale_combined_claim');
            }
          }, Promise.resolve());
          await this.#query(
            transaction,
            `INSERT INTO injection_groups (id, group_id, member_id, site_id, note, occurred_at)
             VALUES (:id, :groupId, :memberId, :siteId, :note, :at)`,
            {
              id: write.group.id,
              groupId,
              memberId: write.group.memberId,
              siteId: write.group.siteId,
              note: write.group.note === null ? null : this.#vault.seal(write.group.note),
              at: write.group.at,
            },
          );
          await write.doses.reduce(async (previous, dose) => {
            await previous;
            await this.#query(
              transaction,
              `INSERT INTO usage_logs (id, group_id, item_id, quantity, kind, occurred_at,
                 site_id, injection_group_id)
               VALUES (:id, :groupId, :itemId, :quantityMg, :kind, :at, :siteId, :injectionGroupId)`,
              {
                ...dose.entry,
                groupId,
                siteId: dose.entry.siteId ?? null,
                injectionGroupId: write.group.id,
              },
            );
          }, Promise.resolve());
        },
      );
      within = await UsageGuard.within(() => work);
    } catch (error) {
      if (!stale || !(error instanceof BackendError && error.code === 'stale_combined_claim')) {
        throw error;
      }
      // Expected: another request took the dose first.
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
            `INSERT INTO usage_logs (id, group_id, item_id, quantity, kind, occurred_at, site_id)
             VALUES (:id, :groupId, :itemId, :quantityMg, :kind, :at, :siteId)`,
            { ...decision.entry, groupId, siteId: decision.entry.siteId ?? null },
          );
        }
        if (decision.removeEntryId) {
          const removed = await this.#query(
            transaction,
            'DELETE FROM usage_logs WHERE id = :entryId RETURNING injection_group_id',
            { entryId: decision.removeEntryId },
          ) as { injection_group_id: string | null }[];
          const injectionGroupId = removed[0]?.injection_group_id ?? null;
          if (injectionGroupId !== null) {
            // Undoing every dose of a combined injection removes the shot's own row with its
            // last entry, so no empty group outlives its uses (001/FR-039).
            await this.#query(
              transaction,
              `DELETE FROM injection_groups
               WHERE id = :injectionGroupId
                 AND NOT EXISTS (SELECT 1 FROM usage_logs WHERE injection_group_id = :injectionGroupId)`,
              { injectionGroupId },
            );
          }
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

  #protocol(row: ProtocolRow): ProtocolRecord {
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
      description: row.description,
      // Sealed like the dose note (002/T-114): the column never holds plaintext.
      notes: row.notes === null ? null : this.#vault.open(row.notes),
      plannedEnd: row.planned_end,
      windowId: row.window_id,
      phases: JSON.parse(row.phases ?? '[]') as ProtocolRecord['phases'],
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
      windowId: row.window_id,
      injectionGroupId: row.injection_group_id,
    };
  }
}
