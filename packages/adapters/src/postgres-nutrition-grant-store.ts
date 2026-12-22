import type {
  GrantPeriod, GrantRead, GrantSection, GrantState, NutritionGrant, NutritionGrantStore,
} from '@x-nurse/application';
import type { Sequelize } from 'sequelize';
import { accountTimeZone, withAccount } from './group-access';

type GrantRow = {
  id: string;
  state: GrantState;
  sections: string;
  period_days: GrantPeriod;
  created_at: Date;
  invite_expires_at: Date;
  professional_name: string | null;
  council: string | null;
  region: string | null;
  registration: string | null;
  kind: string | null;
  country: string | null;
  authority: string | null;
  confirmed_at: Date | null;
  expires_at: Date | null;
  ended_at: Date | null;
};

type ReadRow = {
  id: string; professional_name: string; section: GrantRead['section']; read_at: Date;
};

const columns = `id, array_to_string(sections, ',') AS sections, period_days, created_at,
  invite_expires_at, professional_name, council, region, registration, kind, country, authority,
  confirmed_at, expires_at, ended_at,
  CASE WHEN ended_at IS NOT NULL THEN 'ended'
       WHEN accepted_at IS NULL THEN CASE WHEN invite_expires_at > now() THEN 'invited' ELSE 'ended' END
       WHEN confirmed_at IS NULL THEN 'accepted'
       WHEN expires_at > now() THEN 'active'
       ELSE 'expired' END AS state`;

/** The last whole day of the period, in the member's time zone (021, section 10). */
const periodEnd = (days: string) => (
  `((now() AT TIME ZONE :timeZone)::date + ${days} + 1)::timestamp AT TIME ZONE :timeZone`
);

const dateOf = (value: Date | null): Date | null => (value === null ? null : new Date(value));

/** Grants and history of one member, under the forced account policy (021/FR-022 to FR-026). */
export default class PostgresNutritionGrantStore implements NutritionGrantStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  async invite(memberId: string, input: {
    id: string; sections: readonly GrantSection[]; periodDays: GrantPeriod; tokenHash: string;
  }): Promise<NutritionGrant> {
    const rows = await withAccount(this.#sequelize, memberId, async (transaction) => {
      await this.#sequelize.query(
        `UPDATE nutrition_grants SET ended_at = now()
          WHERE account_id = :memberId AND accepted_at IS NULL AND ended_at IS NULL`,
        { replacements: { memberId }, transaction },
      );
      const [created] = await this.#sequelize.query(
        `INSERT INTO nutrition_grants
           (id, account_id, member_name, sections, period_days, token_hash, invite_expires_at)
         SELECT :id, :memberId, m.name, ARRAY[:sections]::text[], :periodDays, :tokenHash,
                now() + interval '7 days'
           FROM members m WHERE m.account_id = :memberId
         RETURNING ${columns}`,
        { replacements: { ...input, memberId }, transaction },
      );
      return created as GrantRow[];
    });
    return PostgresNutritionGrantStore.#grant(rows[0]!);
  }

  async list(memberId: string): Promise<NutritionGrant[]> {
    const rows = await this.#query<GrantRow>(
      memberId,
      `SELECT ${columns} FROM nutrition_grants WHERE account_id = :memberId
        ORDER BY created_at DESC`,
    );
    return rows.map(PostgresNutritionGrantStore.#grant);
  }

  async confirm(memberId: string, id: string): Promise<boolean> {
    const timeZone = await accountTimeZone(this.#sequelize, memberId);
    return this.#changed(
      memberId,
      `WITH confirmed AS (
         UPDATE nutrition_grants SET confirmed_at = now(), expires_at = ${periodEnd('period_days')}
          WHERE id = :id AND account_id = :memberId AND accepted_at IS NOT NULL
            AND confirmed_at IS NULL AND ended_at IS NULL
         RETURNING id, professional_id
       ), replaced AS (
         UPDATE nutrition_grants g SET ended_at = now() FROM confirmed c
          WHERE g.professional_id = c.professional_id AND g.id <> c.id AND g.ended_at IS NULL
            AND g.account_id = :memberId
       )
       SELECT id FROM confirmed`,
      { id, timeZone },
    );
  }

  async renew(memberId: string, id: string, periodDays: GrantPeriod): Promise<boolean> {
    const timeZone = await accountTimeZone(this.#sequelize, memberId);
    return this.#changed(
      memberId,
      `UPDATE nutrition_grants
          SET period_days = :periodDays, confirmed_at = now(), expires_at = ${periodEnd(':periodDays::integer')}
        WHERE id = :id AND account_id = :memberId AND confirmed_at IS NOT NULL AND ended_at IS NULL
        RETURNING id`,
      { id, periodDays, timeZone },
    );
  }

  setSections(
    memberId: string,
    id: string,
    sections: readonly GrantSection[],
  ): Promise<boolean> {
    return this.#changed(
      memberId,
      `UPDATE nutrition_grants SET sections = ARRAY[:sections]::text[]
        WHERE id = :id AND account_id = :memberId AND ended_at IS NULL RETURNING id`,
      { id, sections },
    );
  }

  end(memberId: string, id: string): Promise<boolean> {
    return this.#changed(
      memberId,
      `UPDATE nutrition_grants SET ended_at = now()
        WHERE id = :id AND account_id = :memberId AND ended_at IS NULL RETURNING id`,
      { id },
    );
  }

  async reads(memberId: string, limit: number | null): Promise<GrantRead[]> {
    const rows = await this.#query<ReadRow>(
      memberId,
      `SELECT r.id, g.professional_name, r.section, r.read_at
         FROM nutrition_grant_reads r JOIN nutrition_grants g ON g.id = r.grant_id
        WHERE r.account_id = :memberId ORDER BY r.read_at DESC LIMIT :limit`,
      { limit },
    );
    return rows.map((row) => ({
      id: row.id,
      professionalName: row.professional_name,
      section: row.section,
      readAt: new Date(row.read_at),
    }));
  }

  /** Ends every access and deletes the history with it (008/FR-015). */
  async purge(memberId: string): Promise<void> {
    await this.#query(memberId, 'DELETE FROM nutrition_grants WHERE account_id = :memberId');
  }

  static #grant(row: GrantRow): NutritionGrant {
    return {
      id: row.id,
      state: row.state,
      sections: row.sections.split(',') as GrantSection[],
      periodDays: row.period_days,
      createdAt: new Date(row.created_at),
      inviteExpiresAt: new Date(row.invite_expires_at),
      professional: row.professional_name === null ? null : {
        name: row.professional_name,
        council: row.council ?? '',
        region: row.region ?? '',
        registration: row.registration ?? '',
        kind: row.kind,
        country: row.country,
        authority: row.authority,
      },
      confirmedAt: dateOf(row.confirmed_at),
      expiresAt: dateOf(row.expires_at),
      endedAt: dateOf(row.ended_at),
    };
  }

  async #changed(
    memberId: string,
    sql: string,
    replacements: Record<string, unknown>,
  ): Promise<boolean> {
    return (await this.#query(memberId, sql, replacements)).length === 1;
  }

  async #query<Row>(
    memberId: string,
    sql: string,
    replacements: Record<string, unknown> = {},
  ): Promise<Row[]> {
    return withAccount(this.#sequelize, memberId, async (transaction) => {
      const [rows] = await this.#sequelize.query(sql, {
        replacements: { ...replacements, memberId }, transaction,
      });
      return rows as Row[];
    });
  }
}
