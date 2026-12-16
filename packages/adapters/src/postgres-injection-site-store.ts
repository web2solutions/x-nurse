import type { InjectionSiteRecord, InjectionSiteStore, InjectionSiteScope } from '@x-nurse/application';
import type { Sequelize } from 'sequelize';
import { withGroup } from './group-access';

/**
 * Postgres injection-site store (XNU-175, 001/FR-044; decision 0019 item 18). The eight initial
 * sites are system rows (member_id NULL), shared by everyone; the rows a member adds belong to
 * that member and position after the system sites in the rotation. Every read and write runs in
 * the caller's group transaction as app_customer (group-access), like the other stores.
 */
export default class PostgresInjectionSiteStore implements InjectionSiteStore {
  readonly #sequelize: Sequelize;

  constructor(sequelize: Sequelize) {
    this.#sequelize = sequelize;
  }

  async list(scope: InjectionSiteScope): Promise<InjectionSiteRecord[]> {
    return withGroup(this.#sequelize, scope.groupId, async (transaction) => {
      const [rows] = await this.#sequelize.query(
        `SELECT id, code, label, member_id AS "memberId"
           FROM injection_sites
          WHERE member_id IS NULL OR member_id = :memberId
          ORDER BY position, created_at`,
        { replacements: { memberId: scope.memberId }, transaction },
      );
      return rows as InjectionSiteRecord[];
    });
  }

  async insert(
    scope: InjectionSiteScope,
    row: { id: string; code: string; label: string },
  ): Promise<void> {
    await withGroup(this.#sequelize, scope.groupId, async (transaction) => {
      await this.#sequelize.query(
        `INSERT INTO injection_sites (id, code, label, member_id, position, created_at)
         VALUES (:id, :code, :label, :memberId,
                 8 + (SELECT count(*) FROM injection_sites WHERE member_id = :memberId),
                 now())`,
        { replacements: { ...row, memberId: scope.memberId }, transaction },
      );
    });
  }

  /**
   * The site recorded on the member's most recent use of the product: the dose entries carry
   * the site since the confirmation started recording it (001/FR-022). Ad-hoc uses, batches,
   * and assume-mode closes recorded none (site_id NULL) and never anchor the rotation. The
   * dose's member comes from its protocol; a group-wide protocol (member_id NULL) anchors the
   * household the same way a personal one does.
   */
  async lastSiteId(scope: InjectionSiteScope, productId: string): Promise<string | null> {
    return withGroup(this.#sequelize, scope.groupId, async (transaction) => {
      const [rows] = await this.#sequelize.query(
        `SELECT ul.site_id AS "siteId"
           FROM usage_logs ul
           JOIN scheduled_doses sd ON sd.usage_log_id = ul.id
           JOIN protocols pr ON pr.id = sd.protocol_id
           JOIN inventory_items item ON item.id = ul.item_id
          WHERE ul.group_id = :groupId
            AND (pr.member_id = :memberId OR pr.member_id IS NULL)
            AND item.product_id = :productId
            AND ul.site_id IS NOT NULL
          ORDER BY ul.occurred_at DESC
          LIMIT 1`,
        {
          replacements: { groupId: scope.groupId, memberId: scope.memberId, productId },
          transaction,
        },
      );
      const row = rows[0] as { siteId: string | null } | undefined;
      return row?.siteId ?? null;
    });
  }
}
