import type { Sequelize, Transaction } from 'sequelize';
import { withAccount } from './group-access';
import type HealthFieldVault from './health-field-vault';

export type AttendanceRow = {
  id: string;
  professionalAccountId: string;
  patientAccountId: string;
  grantId: string | null;
  purpose: 'kyc' | 'test' | null;
  professionalConsent: boolean;
  patientConsent: boolean;
  recordingStored: boolean;
  recordReleased: boolean;
};

export type AttendanceSignal = {
  id: string;
  senderAccountId: string;
  kind: 'offer' | 'answer' | 'ice';
  payload: string;
};

type AttendanceRecord = {
  id: string;
  professional_account_id: string | null;
  professional_id: string | null;
  operator_id: string | null;
  patient_account_id: string;
  grant_id: string | null;
  purpose: 'kyc' | 'test' | null;
  professional_consent: boolean;
  patient_consent: boolean;
  recording_sealed: string | null;
  record_released: boolean;
};

type Run = <Row>(sql: string) => Promise<Row[]>;

const selectAttendance = `SELECT id, professional_account_id, professional_id, operator_id,
            patient_account_id, grant_id, purpose, professional_consent, patient_consent,
            recording_sealed, record_released
     FROM attendances WHERE id = :id`;

const selectSignals = `SELECT id,
            COALESCE(sender_account_id, sender_professional_id, sender_operator_id)
              AS sender_account_id,
            kind, payload
     FROM attendance_signals
     WHERE attendance_id = :attendanceId
     ORDER BY created_at, id`;

function rowOf(row: AttendanceRecord | undefined): AttendanceRow | null {
  if (!row) return null;
  const professionalAccountId = row.professional_id
    ?? row.professional_account_id
    ?? row.operator_id;
  if (!professionalAccountId) return null;
  return {
    id: row.id,
    professionalAccountId,
    patientAccountId: row.patient_account_id,
    grantId: row.grant_id,
    purpose: row.purpose,
    professionalConsent: row.professional_consent,
    patientConsent: row.patient_consent,
    recordingStored: row.recording_sealed !== null,
    recordReleased: row.record_released === true,
  };
}

/** Attendance rows and sealed recordings. Each party reads only a session it belongs to. */
export default class PostgresAttendanceStore {
  readonly #sequelize: Sequelize;

  readonly #vault: HealthFieldVault;

  constructor(sequelize: Sequelize, vault: HealthFieldVault) {
    this.#sequelize = sequelize;
    this.#vault = vault;
  }

  async isProfessional(accountId: string): Promise<boolean> {
    return this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_auth', { transaction });
      const [rows] = await this.#sequelize.query(
        'SELECT professional FROM accounts WHERE id = :accountId',
        { replacements: { accountId }, transaction },
      );
      const row = (rows as { professional: boolean }[])[0];
      return row?.professional === true;
    });
  }

  async grantProfessional(accountId: string): Promise<boolean> {
    return this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_auth', { transaction });
      await this.#sequelize.query(
        'UPDATE accounts SET professional = true WHERE id = :accountId',
        { replacements: { accountId }, transaction },
      );
      const [rows] = await this.#sequelize.query(
        'SELECT professional FROM accounts WHERE id = :accountId',
        { replacements: { accountId }, transaction },
      );
      return (rows as { professional: boolean }[])[0]?.professional === true;
    });
  }

  async create(row: {
    id: string; professionalAccountId: string; patientAccountId: string;
  }): Promise<void> {
    await withAccount(this.#sequelize, row.professionalAccountId, async (transaction) => {
      await this.#sequelize.query(
        `INSERT INTO attendances (id, professional_account_id, patient_account_id)
         VALUES (:id, :professionalAccountId, :patientAccountId)`,
        { replacements: row, transaction },
      );
    });
  }

  async createForProfessional(
    professionalId: string,
    grantId: string,
    id: string,
  ): Promise<boolean> {
    return this.#sequelize.transaction(async (transaction: Transaction) => {
      await this.#sequelize.query(
        "SELECT set_config('app.professional_id', :professionalId, true)",
        { replacements: { professionalId }, transaction },
      );
      await this.#sequelize.query('SET LOCAL ROLE app_professional', { transaction });
      const [grants] = await this.#sequelize.query(
        `SELECT account_id FROM nutrition_grants
         WHERE id = :grantId
           AND professional_id = :professionalId
           AND confirmed_at IS NOT NULL
           AND ended_at IS NULL
           AND expires_at > now()`,
        { replacements: { grantId, professionalId }, transaction },
      );
      const grant = (grants as { account_id: string }[])[0];
      if (!grant) return false;
      await this.#sequelize.query(
        `INSERT INTO attendances (id, professional_id, patient_account_id, grant_id)
         VALUES (:id, :professionalId, :patientAccountId, :grantId)`,
        {
          replacements: {
            id, professionalId, patientAccountId: grant.account_id, grantId,
          },
          transaction,
        },
      );
      return true;
    });
  }

  async read(accountId: string, id: string): Promise<AttendanceRow | null> {
    return withAccount(this.#sequelize, accountId, async (transaction) => {
      const [rows] = await this.#sequelize.query(
        selectAttendance,
        { replacements: { id }, transaction },
      );
      return rowOf((rows as AttendanceRecord[])[0]);
    });
  }

  async readForProfessional(professionalId: string, id: string): Promise<AttendanceRow | null> {
    return this.#as(professionalId, { id }, async (run) => {
      const [row] = await run<AttendanceRecord>(selectAttendance);
      return rowOf(row);
    });
  }

  async listForPatient(accountId: string): Promise<AttendanceRow[]> {
    return withAccount(this.#sequelize, accountId, async (transaction) => {
      const [rows] = await this.#sequelize.query(
        `SELECT id, professional_account_id, professional_id, operator_id, patient_account_id,
                grant_id, purpose, professional_consent, patient_consent, recording_sealed,
                record_released
         FROM attendances
         WHERE patient_account_id = :accountId
         ORDER BY created_at DESC, id`,
        { replacements: { accountId }, transaction },
      );
      return (rows as AttendanceRecord[])
        .map((row) => rowOf(row))
        .filter((row): row is AttendanceRow => row !== null);
    });
  }

  async consent(accountId: string, id: string): Promise<AttendanceRow | null> {
    const current = await this.read(accountId, id);
    if (!current) return null;
    const column = current.professionalAccountId === accountId
      ? 'professional_consent'
      : 'patient_consent';
    await withAccount(this.#sequelize, accountId, async (transaction) => {
      await this.#sequelize.query(
        `UPDATE attendances SET ${column} = true WHERE id = :id`,
        { replacements: { id }, transaction },
      );
    });
    return this.read(accountId, id);
  }

  async consentForProfessional(
    professionalId: string,
    id: string,
  ): Promise<AttendanceRow | null> {
    const current = await this.readForProfessional(professionalId, id);
    if (!current) return null;
    await this.#as(professionalId, { id }, async (run) => {
      await run('UPDATE attendances SET professional_consent = true WHERE id = :id');
    });
    return this.readForProfessional(professionalId, id);
  }

  async addSignal(
    accountId: string,
    attendanceId: string,
    signal: AttendanceSignal,
  ): Promise<void> {
    await withAccount(this.#sequelize, accountId, async (transaction) => {
      await this.#sequelize.query(
        `INSERT INTO attendance_signals (id, attendance_id, sender_account_id, kind, payload)
         VALUES (:id, :attendanceId, :accountId, :kind, :payload)`,
        {
          replacements: {
            id: signal.id,
            attendanceId,
            accountId,
            kind: signal.kind,
            payload: signal.payload,
          },
          transaction,
        },
      );
    });
  }

  async addSignalForProfessional(
    professionalId: string,
    attendanceId: string,
    signal: AttendanceSignal,
  ): Promise<void> {
    await this.#as(professionalId, {
      id: signal.id,
      attendanceId,
      kind: signal.kind,
      payload: signal.payload,
    }, async (run) => {
      await run(
        `INSERT INTO attendance_signals
           (id, attendance_id, sender_professional_id, kind, payload)
         VALUES (
           :id, :attendanceId, current_setting('app.professional_id')::uuid, :kind, :payload
         )`,
      );
    });
  }

  async signals(accountId: string, attendanceId: string): Promise<AttendanceSignal[]> {
    return withAccount(this.#sequelize, accountId, async (transaction) => {
      const [rows] = await this.#sequelize.query(
        selectSignals,
        { replacements: { attendanceId }, transaction },
      );
      return (rows as {
        id: string; sender_account_id: string; kind: AttendanceSignal['kind']; payload: string;
      }[]).map((row) => ({
        id: row.id,
        senderAccountId: row.sender_account_id,
        kind: row.kind,
        payload: row.payload,
      }));
    });
  }

  async signalsForProfessional(
    professionalId: string,
    attendanceId: string,
  ): Promise<AttendanceSignal[]> {
    return this.#as(professionalId, { attendanceId }, async (run) => {
      const rows = await run<{
        id: string; sender_account_id: string; kind: AttendanceSignal['kind']; payload: string;
      }>(selectSignals);
      return rows.map((row) => ({
        id: row.id,
        senderAccountId: row.sender_account_id,
        kind: row.kind,
        payload: row.payload,
      }));
    });
  }

  async release(accountId: string, id: string): Promise<AttendanceRow | null> {
    const current = await this.read(accountId, id);
    if (!current || current.patientAccountId !== accountId) return null;
    await withAccount(this.#sequelize, accountId, async (transaction) => {
      await this.#sequelize.query(
        'UPDATE attendances SET record_released = true WHERE id = :id',
        { replacements: { id }, transaction },
      );
    });
    return this.read(accountId, id);
  }

  async saveRecording(accountId: string, id: string, recording: string): Promise<boolean> {
    const current = await this.read(accountId, id);
    if (!current || !current.professionalConsent || !current.patientConsent) return false;
    const sealed = this.#vault.seal(recording);
    await withAccount(this.#sequelize, accountId, async (transaction) => {
      await this.#sequelize.query(
        'UPDATE attendances SET recording_sealed = :sealed WHERE id = :id',
        { replacements: { id, sealed }, transaction },
      );
    });
    return true;
  }

  async deleteRecording(accountId: string, id: string): Promise<AttendanceRow | null> {
    const current = await this.read(accountId, id);
    if (!current || current.patientAccountId !== accountId) return null;
    await withAccount(this.#sequelize, accountId, async (transaction) => {
      await this.#sequelize.query(
        'UPDATE attendances SET recording_sealed = NULL WHERE id = :id',
        { replacements: { id }, transaction },
      );
    });
    return this.read(accountId, id);
  }

  async createForOperator(
    operatorId: string,
    patientAccountId: string,
    purpose: 'kyc' | 'test',
    id: string,
  ): Promise<boolean> {
    return this.#operator(operatorId, {
      id, patientAccountId, purpose,
    }, async (run) => {
      const accounts = await run<{ id: string }>(
        'SELECT id FROM accounts WHERE id = :patientAccountId',
      );
      if (!accounts[0]) return false;
      await run(
        `INSERT INTO attendances (id, operator_id, patient_account_id, purpose)
         VALUES (:id, current_setting('app.operator_id')::uuid, :patientAccountId, :purpose)`,
      );
      return true;
    });
  }

  async readForOperator(operatorId: string, id: string): Promise<AttendanceRow | null> {
    return this.#operator(operatorId, { id }, async (run) => {
      const [row] = await run<AttendanceRecord>(selectAttendance);
      return rowOf(row);
    });
  }

  async consentForOperator(operatorId: string, id: string): Promise<AttendanceRow | null> {
    const current = await this.readForOperator(operatorId, id);
    if (!current) return null;
    await this.#operator(operatorId, { id }, async (run) => {
      await run('UPDATE attendances SET professional_consent = true WHERE id = :id');
    });
    return this.readForOperator(operatorId, id);
  }

  async addSignalForOperator(
    operatorId: string,
    attendanceId: string,
    signal: AttendanceSignal,
  ): Promise<void> {
    await this.#operator(operatorId, {
      id: signal.id,
      attendanceId,
      kind: signal.kind,
      payload: signal.payload,
    }, async (run) => {
      await run(
        `INSERT INTO attendance_signals
           (id, attendance_id, sender_operator_id, kind, payload)
         VALUES (
           :id, :attendanceId, current_setting('app.operator_id')::uuid, :kind, :payload
         )`,
      );
    });
  }

  async signalsForOperator(
    operatorId: string,
    attendanceId: string,
  ): Promise<AttendanceSignal[]> {
    return this.#operator(operatorId, { attendanceId }, async (run) => {
      const rows = await run<{
        id: string; sender_account_id: string; kind: AttendanceSignal['kind']; payload: string;
      }>(selectSignals);
      return rows.map((row) => ({
        id: row.id,
        senderAccountId: row.sender_account_id,
        kind: row.kind,
        payload: row.payload,
      }));
    });
  }

  async saveRecordingForOperator(
    operatorId: string,
    id: string,
    recording: string,
  ): Promise<boolean> {
    const current = await this.readForOperator(operatorId, id);
    if (!current || !current.professionalConsent || !current.patientConsent) return false;
    const sealed = this.#vault.seal(recording);
    await this.#operator(operatorId, { id, sealed }, async (run) => {
      await run('UPDATE attendances SET recording_sealed = :sealed WHERE id = :id');
    });
    return true;
  }

  async saveRecordingForProfessional(
    professionalId: string,
    id: string,
    recording: string,
  ): Promise<boolean> {
    const current = await this.readForProfessional(professionalId, id);
    if (!current || !current.professionalConsent || !current.patientConsent) return false;
    const sealed = this.#vault.seal(recording);
    await this.#as(professionalId, { id, sealed }, async (run) => {
      await run('UPDATE attendances SET recording_sealed = :sealed WHERE id = :id');
    });
    return true;
  }

  #as<T>(
    professionalId: string,
    values: Record<string, unknown>,
    work: (run: Run) => Promise<T>,
  ): Promise<T> {
    return this.#sequelize.transaction(async (transaction: Transaction) => {
      await this.#sequelize.query(
        "SELECT set_config('app.professional_id', :professionalId, true)",
        { replacements: { professionalId }, transaction },
      );
      await this.#sequelize.query('SET LOCAL ROLE app_professional', { transaction });
      return work(async <Row>(sql: string) => {
        const [rows] = await this.#sequelize.query(sql, { replacements: values, transaction });
        return rows as Row[];
      });
    });
  }

  #operator<T>(
    operatorId: string,
    values: Record<string, unknown>,
    work: (run: Run) => Promise<T>,
  ): Promise<T> {
    return this.#sequelize.transaction(async (transaction: Transaction) => {
      await this.#sequelize.query(
        "SELECT set_config('app.operator_id', :operatorId, true)",
        { replacements: { operatorId }, transaction },
      );
      await this.#sequelize.query('SET LOCAL ROLE app_operator', { transaction });
      return work(async <Row>(sql: string) => {
        const [rows] = await this.#sequelize.query(sql, { replacements: values, transaction });
        return rows as Row[];
      });
    });
  }
}
