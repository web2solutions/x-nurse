import type { Profile, ProfileStore } from '@x-nurse/application';
import type { Sequelize } from 'sequelize';
import {
  type Envelope, type HealthField, openHealth, sealHealth,
} from './envelope';
import { withGroup } from './group-access';

type ProfileRow = {
  name: string;
  contact_email: string | null;
  mobile_phone: string | null;
  activity_level: Profile['activityLevel'];
  training_type: Profile['trainingType'];
  wrapped_key: string | null;
  sealed: Envelope['fields'] | null;
};

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

/**
 * The member's profile on Postgres (XNU-98, 001/FR-002, NFR-001, decision 0012). Weight, height,
 * biological sex, date of birth, goals, and health notes are sealed with the envelope before
 * they are written, so the table holds only ciphertext for them. Every statement runs as
 * app_customer under the group policy.
 */
export default class PostgresProfileStore implements ProfileStore {
  readonly #sequelize: Sequelize;

  readonly #key: Buffer;

  /** `healthKey` is the HEALTH_DATA_KEY master key, 32 bytes. */
  constructor(sequelize: Sequelize, healthKey: Buffer) {
    this.#sequelize = sequelize;
    this.#key = healthKey;
  }

  async profile(groupId: string, memberId: string): Promise<Profile | null> {
    if (!uuid.test(memberId)) {
      return null;
    }
    const rows = await withGroup(this.#sequelize, groupId, async (transaction) => {
      const [found] = await this.#sequelize.query(
        `SELECT m.name, p.contact_email, p.mobile_phone, p.activity_level, p.training_type,
           p.wrapped_key, p.sealed
         FROM members m LEFT JOIN profiles p ON p.member_id = m.id
         WHERE m.id = :memberId`,
        { replacements: { memberId }, transaction },
      );
      return found as ProfileRow[];
    });
    const row = rows[0];
    if (!row) {
      return null;
    }
    const health = row.wrapped_key && row.sealed
      ? openHealth({ wrappedKey: row.wrapped_key, fields: row.sealed }, this.#key)
      : {};
    const number = (value: string | undefined) => (value === undefined ? null : Number(value));
    return {
      name: row.name,
      contactEmail: row.contact_email,
      mobilePhone: row.mobile_phone,
      weightKg: number(health.weight),
      heightCm: number(health.height),
      biologicalSex: (health.biologicalSex ?? null) as Profile['biologicalSex'],
      dateOfBirth: health.dateOfBirth ?? null,
      activityLevel: row.activity_level,
      trainingType: row.training_type,
      goals: health.goals ?? '',
      healthNotes: health.healthNotes ?? '',
    };
  }

  async save(groupId: string, memberId: string, profile: Profile, at: Date): Promise<boolean> {
    if (!uuid.test(memberId)) {
      return false;
    }
    return withGroup(this.#sequelize, groupId, async (transaction) => {
      const [, renamed] = await this.#sequelize.query(
        'UPDATE members SET name = :name WHERE id = :memberId',
        { replacements: { name: profile.name, memberId }, transaction },
      );
      if (((renamed as { rowCount?: number } | undefined)?.rowCount ?? 0) === 0) {
        return false;
      }
      const [existing] = await this.#sequelize.query(
        'SELECT wrapped_key FROM profiles WHERE member_id = :memberId',
        { replacements: { memberId }, transaction },
      ) as [{ wrapped_key: string }[], unknown];
      // A field the member left empty is not sealed at all, so it reads back as null.
      const given = Object.entries({
        weight: profile.weightKg,
        height: profile.heightCm,
        biologicalSex: profile.biologicalSex,
        dateOfBirth: profile.dateOfBirth,
        goals: profile.goals,
        healthNotes: profile.healthNotes,
      }).filter((entry): entry is [HealthField, string | number] => entry[1] !== null);
      const envelope = sealHealth(
        Object.fromEntries(given.map(([name, value]) => [name, String(value)])),
        this.#key,
        existing[0]?.wrapped_key,
      );
      await this.#sequelize.query(
        `INSERT INTO profiles (member_id, group_id, contact_email, mobile_phone, activity_level,
           training_type, wrapped_key, sealed, updated_at)
         VALUES (:memberId, :groupId, :contactEmail, :mobilePhone, :activityLevel, :trainingType,
           :wrappedKey, CAST(:sealed AS jsonb), :at)
         ON CONFLICT (member_id) DO UPDATE SET contact_email = EXCLUDED.contact_email,
           mobile_phone = EXCLUDED.mobile_phone, activity_level = EXCLUDED.activity_level,
           training_type = EXCLUDED.training_type, wrapped_key = EXCLUDED.wrapped_key,
           sealed = EXCLUDED.sealed, updated_at = EXCLUDED.updated_at`,
        {
          replacements: {
            memberId,
            groupId,
            contactEmail: profile.contactEmail,
            mobilePhone: profile.mobilePhone,
            activityLevel: profile.activityLevel,
            trainingType: profile.trainingType,
            wrappedKey: envelope.wrappedKey,
            sealed: JSON.stringify(envelope.fields),
            at,
          },
          transaction,
        },
      );
      return true;
    });
  }
}
