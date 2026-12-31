import type { Profile, ProfileStore } from '@x-nurse/application';
import type { Sequelize, Transaction } from 'sequelize';
import { withAccount } from './group-access';
import type HealthFieldVault from './health-field-vault';
import LocalCustomerCustody from './local-customer-custody';
import { ProfileRows } from './profile-health';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

/**
 * The member's profile on Postgres (XNU-98, 001/FR-002, NFR-001, decisions 0012 and 0013).
 * Weight, height, biological sex, date of birth, goals, and health notes are sealed with the
 * health-field key ring before they are written. Every statement runs as app_customer under
 * the account's own policy, so the member reads and writes only the profile of their account.
 */
export default class PostgresMemberProfileStore implements ProfileStore {
  readonly #sequelize: Sequelize;

  readonly #rows: ProfileRows;

  readonly #custody: LocalCustomerCustody | null;

  readonly #report: (error: unknown) => void;

  /** `report` keeps an error that a saved profile hides from its customer (038/FR-009). */
  constructor(
    sequelize: Sequelize,
    vault: HealthFieldVault,
    custody: LocalCustomerCustody | null = null,
    report: (error: unknown) => void = () => undefined,
  ) {
    this.#sequelize = sequelize;
    this.#rows = new ProfileRows(sequelize, vault);
    this.#custody = custody;
    this.#report = report;
  }

  async profile(accountId: string, memberId: string): Promise<Profile | null> {
    if (!uuid.test(memberId)) {
      return null;
    }
    return withAccount(this.#sequelize, accountId, async (transaction) => {
      const [members] = await this.#sequelize.query(
        'SELECT name, EXISTS (SELECT 1 FROM profiles WHERE member_id = :memberId AND lake_consent) AS consent FROM members WHERE id = :memberId AND account_id = :accountId',
        { replacements: { memberId, accountId }, transaction },
      ) as [{ name: string; consent: boolean }[], unknown];
      const member = members[0];
      if (!member) {
        return null;
      }
      const stored = await this.#rows.read(transaction, memberId);
      return {
        name: member.name,
        ...(member.consent ? { lakeConsent: true } : {}),
        contactEmail: stored.contactEmail,
        mobilePhone: stored.mobilePhone,
        weightKg: stored.health.weightKg,
        heightCm: stored.health.heightCm,
        biologicalSex: stored.health.biologicalSex,
        dateOfBirth: stored.health.dateOfBirth,
        activityLevel: stored.activityLevel,
        trainingType: stored.trainingType,
        goals: stored.health.goals ?? '',
        healthNotes: stored.health.healthNotes ?? '',
      };
    });
  }

  async save(accountId: string, memberId: string, profile: Profile, at: Date): Promise<boolean> {
    if (!uuid.test(memberId)) {
      return false;
    }
    if (profile.lakeConsent === undefined) {
      const saved = await this.#write(accountId, memberId, profile, at);
      if (saved && this.#custody) await this.#bindEarlier(this.#custody, accountId, memberId);
      return saved;
    }
    if (!this.#custody) {
      return this.#write(accountId, memberId, profile, at, (transaction) => (
        LocalCustomerCustody.assertUnbound(this.#sequelize, transaction)
      ));
    }
    if (profile.lakeConsent) {
      return this.#custody.withLease((lease) => this.#write(
        accountId,
        memberId,
        profile,
        at,
        (transaction) => LocalCustomerCustody.bind(
          this.#sequelize,
          lease.authority.identity,
          transaction,
        ),
      ), { initialize: true });
    }
    return this.#custody.withLease((lease) => lease.revoke(() => this.#write(
      accountId,
      memberId,
      profile,
      at,
      (transaction) => LocalCustomerCustody.assertBinding(
        this.#sequelize,
        lease.authority.identity,
        transaction,
        false,
      ),
    // A false response commits only after the account-scoped member update finds no row.
    ), () => true), { initialize: true, allowBlocked: true });
  }

  /**
   * The form sends the consent only when it changes, so one that is older than the custody has no
   * binding (decision 0084). A custody that refuses does not refuse the profile: the
   * export goes on refusing, and the next save tries again.
   */
  async #bindEarlier(
    custody: LocalCustomerCustody,
    accountId: string,
    memberId: string,
  ): Promise<void> {
    try {
      const waits = await withAccount(this.#sequelize, accountId, async (transaction) => {
        const [rows] = await this.#sequelize.query(
          `SELECT 1 FROM profiles WHERE member_id = :memberId AND lake_consent
             AND NOT EXISTS (SELECT 1 FROM lake_customer_custody)`,
          { replacements: { memberId }, transaction },
        );
        return rows.length > 0;
      });
      if (!waits) return;
      await custody.withLease(async (lease) => {
        try {
          await withAccount(this.#sequelize, accountId, async (transaction) => {
            // A withdrawal or a close can commit before the lease. Both take it, so the consent
            // that is read here stays until the binding commits.
            const [rows] = await this.#sequelize.query(
              'SELECT 1 FROM profiles WHERE member_id = :memberId AND lake_consent FOR SHARE',
              { replacements: { memberId }, transaction },
            );
            if (rows.length === 0) return;
            await LocalCustomerCustody.bind(this.#sequelize, lease.authority.identity, transaction);
          });
        } catch (error) {
          // Expected: the binding rolled back and no file changed. An error that leaves the lease
          // blocks the authority, and a later save could not bind any more.
          this.#report(error);
        }
      }, { initialize: true });
    } catch (error) {
      // Expected: a custody that is busy, blocked, or out of reach (disk, permission). The profile
      // is already saved, so no error may leave: the export refuses until a later save binds.
      this.#report(error);
    }
  }

  async #write(
    accountId: string,
    memberId: string,
    profile: Profile,
    at: Date,
    custody?: (transaction: Transaction) => Promise<void>,
  ): Promise<boolean> {
    return withAccount(this.#sequelize, accountId, async (transaction) => {
      const [, renamed] = await this.#sequelize.query(
        'UPDATE members SET name = :name WHERE id = :memberId AND account_id = :accountId',
        { replacements: { name: profile.name, memberId, accountId }, transaction },
      );
      if (((renamed as { rowCount?: number } | undefined)?.rowCount ?? 0) === 0) {
        // A late withdrawal still proves the authority binding before its not-found commit.
        if (profile.lakeConsent === false) await custody?.(transaction);
        return false;
      }
      await custody?.(transaction);
      await this.#rows.write(transaction, memberId, {
        contactEmail: profile.contactEmail,
        mobilePhone: profile.mobilePhone,
        activityLevel: profile.activityLevel,
        trainingType: profile.trainingType,
        health: {
          weightKg: profile.weightKg,
          heightCm: profile.heightCm,
          biologicalSex: profile.biologicalSex,
          dateOfBirth: profile.dateOfBirth,
          goals: profile.goals,
          healthNotes: profile.healthNotes,
        },
      }, at);
      if (profile.lakeConsent !== undefined) {
        await this.#sequelize.query(
          'UPDATE profiles SET lake_consent = :consent WHERE member_id = :memberId',
          { replacements: { memberId, consent: profile.lakeConsent }, transaction },
        );
      }
      return true;
    });
  }
}
