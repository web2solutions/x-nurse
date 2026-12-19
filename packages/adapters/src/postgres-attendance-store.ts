import type { Sequelize } from 'sequelize';
import { withAccount } from './group-access';
import type HealthFieldVault from './health-field-vault';

export type AttendanceRow = {
  id: string;
  professionalAccountId: string;
  patientAccountId: string;
  professionalConsent: boolean;
  patientConsent: boolean;
  recordingStored: boolean;
};

export type AttendanceSignal = {
  id: string;
  senderAccountId: string;
  kind: 'offer' | 'answer' | 'ice';
  payload: string;
};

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

  async read(accountId: string, id: string): Promise<AttendanceRow | null> {
    return withAccount(this.#sequelize, accountId, async (transaction) => {
      const [rows] = await this.#sequelize.query(
        `SELECT id, professional_account_id, patient_account_id,
                professional_consent, patient_consent, recording_sealed
         FROM attendances WHERE id = :id`,
        { replacements: { id }, transaction },
      );
      const row = (rows as {
        id: string;
        professional_account_id: string;
        patient_account_id: string;
        professional_consent: boolean;
        patient_consent: boolean;
        recording_sealed: string | null;
      }[])[0];
      if (!row) return null;
      return {
        id: row.id,
        professionalAccountId: row.professional_account_id,
        patientAccountId: row.patient_account_id,
        professionalConsent: row.professional_consent,
        patientConsent: row.patient_consent,
        recordingStored: row.recording_sealed !== null,
      };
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

  async signals(accountId: string, attendanceId: string): Promise<AttendanceSignal[]> {
    return withAccount(this.#sequelize, accountId, async (transaction) => {
      const [rows] = await this.#sequelize.query(
        `SELECT id, sender_account_id, kind, payload
         FROM attendance_signals
         WHERE attendance_id = :attendanceId
         ORDER BY created_at, id`,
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
}
