import type { BiologicalSex } from '@x-nurse/application';
import type { Sequelize, Transaction } from 'sequelize';
import type HealthFieldVault from './health-field-vault';

/**
 * The profile's health fields (001/NFR-001, decision 0013). They are sealed together as one
 * value with the health-field key ring, so `profiles.sealed` holds only ciphertext; a field the
 * member left empty is not in the sealed record and reads back as null.
 */
export type ProfileHealth = {
  weightKg: number | null;
  heightCm: number | null;
  biologicalSex: BiologicalSex | null;
  dateOfBirth: string | null;
  goals: string | null;
  healthNotes: string | null;
};

/** One `profiles` row as both profile stores read and write it. */
export type StoredProfile = {
  contactEmail: string | null;
  mobilePhone: string | null;
  activityLevel: 'sedentary' | 'moderate' | 'active' | 'athlete' | null;
  trainingType: 'weight_training' | 'cardio' | 'mixed' | 'none' | null;
  health: ProfileHealth;
};

const noHealth: ProfileHealth = {
  weightKg: null,
  heightCm: null,
  biologicalSex: null,
  dateOfBirth: null,
  goals: null,
  healthNotes: null,
};

export const emptyProfile: StoredProfile = {
  contactEmail: null,
  mobilePhone: null,
  activityLevel: null,
  trainingType: null,
  health: noHealth,
};

type ProfileRow = {
  contact_email: string | null;
  mobile_phone: string | null;
  activity_level: StoredProfile['activityLevel'];
  training_type: StoredProfile['trainingType'];
  sealed: string | null;
};

/** Reads and writes `profiles` rows inside a transaction the caller already scoped. */
export class ProfileRows {
  readonly #sequelize: Sequelize;

  readonly #vault: HealthFieldVault;

  constructor(sequelize: Sequelize, vault: HealthFieldVault) {
    this.#sequelize = sequelize;
    this.#vault = vault;
  }

  /** The member's stored profile, or the empty profile when the member never saved one. */
  async read(transaction: Transaction, memberId: string): Promise<StoredProfile> {
    const [rows] = await this.#sequelize.query(
      `SELECT contact_email, mobile_phone, activity_level, training_type, sealed
       FROM profiles WHERE member_id = :memberId`,
      { replacements: { memberId }, transaction },
    ) as [ProfileRow[], unknown];
    const row = rows[0];
    if (!row) {
      return emptyProfile;
    }
    return {
      contactEmail: row.contact_email,
      mobilePhone: row.mobile_phone,
      activityLevel: row.activity_level,
      trainingType: row.training_type,
      health: row.sealed === null
        ? noHealth
        : { ...noHealth, ...JSON.parse(this.#vault.open(row.sealed)) as Partial<ProfileHealth> },
    };
  }

  /** Inserts or replaces the member's row; the group comes from the transaction's scope. */
  async write(
    transaction: Transaction,
    memberId: string,
    profile: StoredProfile,
    at: Date,
  ): Promise<void> {
    const given = Object.fromEntries(
      Object.entries(profile.health).filter((entry) => entry[1] !== null && entry[1] !== ''),
    );
    await this.#sequelize.query(
      `INSERT INTO profiles (member_id, group_id, contact_email, mobile_phone, activity_level,
         training_type, sealed, updated_at)
       VALUES (:memberId, NULLIF(current_setting('app.group_id', true), '')::uuid, :contactEmail,
         :mobilePhone, :activityLevel, :trainingType, :sealed, :at)
       ON CONFLICT (member_id) DO UPDATE SET contact_email = EXCLUDED.contact_email,
         mobile_phone = EXCLUDED.mobile_phone, activity_level = EXCLUDED.activity_level,
         training_type = EXCLUDED.training_type, sealed = EXCLUDED.sealed,
         updated_at = EXCLUDED.updated_at`,
      {
        replacements: {
          memberId,
          contactEmail: profile.contactEmail,
          mobilePhone: profile.mobilePhone,
          activityLevel: profile.activityLevel,
          trainingType: profile.trainingType,
          sealed: Object.keys(given).length === 0
            ? null
            : this.#vault.seal(JSON.stringify(given)),
          at,
        },
        transaction,
      },
    );
  }
}
