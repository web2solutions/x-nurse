import { randomUUID } from 'node:crypto';
import {
  deleteAccount, ExerciseName, type OwnedMember, type StoredCitation,
} from '@x-nurse/domain';
import type {
  MemberPost, RankRow, StoredEstimate, VideoRecord, VideoState,
} from '@x-nurse/application';
import type { Sequelize, Transaction } from 'sequelize';
import { withAccount, withGroup } from './group-access';
import LocalCustomerCustody from './local-customer-custody';

type QueryRow = Record<string, unknown>;

/** Server rows for the x-coach items the owner pulled into this cut. */
export default class PostgresCoachStore {
  readonly #sequelize: Sequelize;

  readonly #custody: LocalCustomerCustody | null;

  constructor(sequelize: Sequelize, custody: LocalCustomerCustody | null = null) {
    this.#sequelize = sequelize;
    this.#custody = custody;
  }

  async rows(): Promise<RankRow[]> {
    const [listed] = await this.#sequelize.query(
      `SELECT account_id, display_name, completed_sessions, reaction_count
       FROM training_public_rank()`,
    );
    return (listed as QueryRow[]).map((row) => ({
      accountId: String(row.account_id),
      displayName: String(row.display_name),
      completedSessions: Number(row.completed_sessions),
      reactionCount: Number(row.reaction_count),
    }));
  }

  async listEstimates(accountId: string): Promise<QueryRow[]> {
    const rows = await withAccount(this.#sequelize, accountId, (transaction) => this.#query(
      transaction,
      `SELECT e.id, e.amount_mg, e.vials, e.cost_usd, e.price_used,
              e.high_amount_mg, e.high_vials, e.high_cost_usd, e.high_price_used,
              e.notice, e.created_at, p.name AS product_name
       FROM member_cycle_estimates e
       LEFT JOIN products p ON p.id = e.product_id
       ORDER BY e.created_at DESC`,
      {},
    ));
    return rows as QueryRow[];
  }

  async board(accountId: string, memberId: string): Promise<{
    compounds: QueryRow[];
    protocols: QueryRow[];
    stacks: QueryRow[];
  }> {
    const compounds = await this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_public', { transaction });
      return this.#query(
        transaction,
        `SELECT p.id, p.slug, p.name, p.common_dose, p.vial_size, p.guide,
                p.reference_unit_price_usd, p.second_reference_unit_price_usd,
                i.dose_frequency, i.cycle_min_weeks, i.cycle_max_weeks
         FROM products p
         LEFT JOIN product_import_profiles i ON i.product_id = p.id
         WHERE p.lifecycle = 'published' AND p.visibility = 'public'
         ORDER BY p.name`,
        {},
      );
    });
    const stacks = await this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_public', { transaction });
      return this.#query(
        transaction,
        `SELECT s.slug, s.name, m.compound_slug, m.compound_name, m.dose_min, m.dose_max,
                m.unit, m.frequency, m.week_from, m.week_to, m.span, m.position,
                COALESCE(by_slug.slug, by_name.slug) AS product_slug
         FROM stacks s
         JOIN stack_members m ON m.stack_id = s.id
         LEFT JOIN products by_slug
           ON by_slug.slug = m.compound_slug AND by_slug.lifecycle = 'published'
          AND by_slug.visibility = 'public'
         LEFT JOIN products by_name
           ON by_slug.id IS NULL AND by_name.name = m.compound_name
          AND by_name.lifecycle = 'published' AND by_name.visibility = 'public'
          AND (
            SELECT count(*) FROM products named
             WHERE named.name = m.compound_name
               AND named.lifecycle = 'published' AND named.visibility = 'public'
          ) = 1
         WHERE s.published
         ORDER BY s.name, m.position`,
        {},
      );
    });
    const protocols = await withAccount(this.#sequelize, accountId, (transaction) => this.#query(
      transaction,
      `SELECT p.id, p.name, p.dose_mg, p.frequency, p.state, p.product_id, p.item_id,
              p.started_on, p.planned_end, i.total_mg
       FROM protocols p
       LEFT JOIN inventory_items i ON i.id = p.item_id
       WHERE p.member_id = :memberId AND p.state IN ('active', 'paused')
       ORDER BY p.name`,
      { memberId },
    ));
    return {
      compounds: compounds as QueryRow[],
      protocols: protocols as QueryRow[],
      stacks: stacks as QueryRow[],
    };
  }

  async saveEstimate(row: StoredEstimate): Promise<void> {
    await withAccount(this.#sequelize, row.accountId, (transaction) => this.#query(
      transaction,
      `INSERT INTO member_cycle_estimates (
         id, account_id, product_id, amount_mg, vials, cost_usd, price_used,
         high_amount_mg, high_vials, high_cost_usd, high_price_used, notice
       ) VALUES (
         :id, :accountId, :productId, :lowAmountMg, :lowVials, :lowCostUsd, :lowPriceUsed,
         :highAmountMg, :highVials, :highCostUsd, :highPriceUsed, :notice
       )`,
      { id: randomUUID(), ...row },
    ));
  }

  async saveCitation(productId: string, citation: StoredCitation): Promise<void> {
    await this.#asOperator((transaction) => this.#query(
      transaction,
      `INSERT INTO product_citations (
         id, product_id, chemical_key, citation_class, title, journal, year, public_id, fact, pubchem_cid
       ) VALUES (
         :id, :productId, :chemicalKey, :citationClass, :title, :journal, :year, :publicId, :fact, :pubchemCid
       )`,
      {
        id: randomUUID(),
        productId,
        chemicalKey: citation.chemicalKey,
        citationClass: citation.citationClass,
        title: citation.title,
        journal: citation.journal,
        year: citation.year,
        publicId: citation.publicId,
        fact: citation.fact,
        pubchemCid: citation.pubchemCid,
      },
    ));
  }

  listCitationsForMember(accountId: string, productId: string): Promise<StoredCitation[]> {
    return withAccount(
      this.#sequelize,
      accountId,
      (transaction) => this.#citationRows(transaction, productId),
    );
  }

  listCitations(productId: string): Promise<StoredCitation[]> {
    return this.#asOperator((transaction) => this.#citationRows(transaction, productId));
  }

  async #citationRows(transaction: Transaction, productId: string): Promise<StoredCitation[]> {
    const listed = await this.#query(
      transaction,
      `SELECT chemical_key, citation_class, title, journal, year, public_id, fact, pubchem_cid
       FROM product_citations WHERE product_id = :productId ORDER BY created_at`,
      { productId },
    );
    return (listed as QueryRow[]).map((row) => ({
      chemicalKey: String(row.chemical_key),
      citationClass: row.citation_class as StoredCitation['citationClass'],
      title: String(row.title),
      journal: row.journal === null ? null : String(row.journal),
      year: row.year === null ? null : Number(row.year),
      publicId: row.public_id === null ? null : String(row.public_id),
      fact: String(row.fact),
      pubchemCid: row.pubchem_cid === null ? null : String(row.pubchem_cid),
      labeledCommunity: row.citation_class === 'community',
    }));
  }

  async videoByName(name: string): Promise<VideoState | null> {
    return this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_public', { transaction });
      const [listed] = await this.#sequelize.query(
        'SELECT id FROM library_exercises WHERE normalized_name = :name',
        { replacements: { name: ExerciseName.normalize(name) }, transaction },
      );
      const row = (listed as QueryRow[])[0];
      if (!row) {
        return null;
      }
      const [videos] = await this.#sequelize.query(
        'SELECT content_type, byte_length FROM exercise_videos WHERE exercise_id = :exerciseId',
        { replacements: { exerciseId: String(row.id) }, transaction },
      );
      const video = (videos as QueryRow[])[0];
      if (!video) {
        return { available: false, reason: 'no-rights-cleared-file' };
      }
      const contentType = video.content_type === 'video/mp4' ? 'video/mp4' : 'video/webm';
      return { available: true, contentType, byteLength: Number(video.byte_length) };
    });
  }

  async listPublicCitations(productId: string): Promise<StoredCitation[]> {
    return this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_public', { transaction });
      return this.#citationRows(transaction, productId);
    });
  }

  async find(exerciseId: string): Promise<VideoRecord | null> {
    const [listed] = await this.#sequelize.query(
      `SELECT content_type, byte_length, sha256, body
       FROM exercise_videos WHERE exercise_id = :exerciseId`,
      { replacements: { exerciseId } },
    );
    const row = (listed as QueryRow[])[0];
    if (!row) {
      return null;
    }
    const body = row.body instanceof Uint8Array
      ? row.body
      : new Uint8Array(row.body as ArrayBuffer);
    const contentType = row.content_type === 'video/mp4' ? 'video/mp4' : 'video/webm';
    return {
      contentType,
      byteLength: Number(row.byte_length),
      sha256: String(row.sha256),
      body,
    };
  }

  async saveVideo(exerciseId: string, video: VideoRecord): Promise<void> {
    await this.#asOperator((transaction) => this.#query(
      transaction,
      `INSERT INTO exercise_videos (exercise_id, content_type, byte_length, sha256, body)
       VALUES (:exerciseId, :contentType, :byteLength, :sha256, decode(:body, 'hex'))
       ON CONFLICT (exercise_id) DO UPDATE SET
         content_type = EXCLUDED.content_type,
         byte_length = EXCLUDED.byte_length,
         sha256 = EXCLUDED.sha256,
         body = EXCLUDED.body,
         stored_at = now()`,
      {
        exerciseId,
        contentType: video.contentType,
        byteLength: video.byteLength,
        sha256: video.sha256,
        body: Buffer.from(video.body).toString('hex'),
      },
    ));
  }

  postId(): string {
    this.#sequelize.getDialect();
    return randomUUID();
  }

  async savePost(post: MemberPost): Promise<void> {
    await withAccount(this.#sequelize, post.accountId, (transaction) => this.#query(
      transaction,
      `INSERT INTO member_posts (id, account_id, area, title, body, created_at)
       VALUES (:id, :accountId, :area, :title, :body, :createdAt)`,
      post,
    ));
  }

  async listPosts(area: MemberPost['area']): Promise<MemberPost[]> {
    return this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_customer', { transaction });
      const [listed] = await this.#sequelize.query(
        `SELECT id, account_id, area, title, body, created_at
         FROM member_posts WHERE area = :area ORDER BY created_at`,
        { replacements: { area }, transaction },
      );
      return (listed as QueryRow[]).map((row) => PostgresCoachStore.#post(row));
    });
  }

  async findPost(id: string): Promise<MemberPost | null> {
    return this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_customer', { transaction });
      const [listed] = await this.#sequelize.query(
        `SELECT id, account_id, area, title, body, created_at
         FROM member_posts WHERE id = :id`,
        { replacements: { id }, transaction },
      );
      const row = (listed as QueryRow[])[0];
      return row ? PostgresCoachStore.#post(row) : null;
    });
  }

  /** Rewrites the text the person typed. The id, area, and original time stay. */
  async replacePost(post: MemberPost): Promise<void> {
    await withAccount(this.#sequelize, post.accountId, async (transaction) => {
      await this.#query(
        transaction,
        'DELETE FROM member_posts WHERE id = :id AND account_id = :accountId',
        post,
      );
      await this.#query(
        transaction,
        `INSERT INTO member_posts (id, account_id, area, title, body, created_at)
         VALUES (:id, :accountId, :area, :title, :body, :createdAt)`,
        post,
      );
    });
  }

  async removePost(accountId: string, id: string): Promise<void> {
    await withAccount(this.#sequelize, accountId, (transaction) => this.#query(
      transaction,
      'DELETE FROM member_posts WHERE id = :id AND account_id = :accountId',
      { id, accountId },
    ));
  }

  static #post(row: QueryRow): MemberPost {
    return {
      id: String(row.id),
      accountId: String(row.account_id),
      area: row.area === 'blog' ? 'blog' : 'looksmaxxing',
      title: String(row.title),
      body: String(row.body),
      createdAt: new Date(String(row.created_at)),
    };
  }

  async membersOfAccount(
    accountId: string,
  ): Promise<{ groupId: string; members: OwnedMember[] } | null> {
    const groupId = await this.#sequelize.transaction(async (transaction) => {
      // app_api cannot read accounts. app_auth can, which is how sign-in finds the group.
      await this.#sequelize.query('SET LOCAL ROLE app_auth', { transaction });
      const [accounts] = await this.#sequelize.query(
        'SELECT group_id FROM accounts WHERE id = :accountId',
        { replacements: { accountId }, transaction },
      );
      const group = (accounts as QueryRow[])[0];
      return group ? String(group.group_id) : null;
    });
    if (groupId === null) {
      return null;
    }
    const members = await withGroup(
      this.#sequelize,
      groupId,
      (transaction) => this.#members(transaction, groupId),
    );
    return { groupId, members };
  }

  async apply(input: {
    groupId: string;
    accountId: string;
    ownerAccountId: string | null;
    deletedGroup: boolean;
    actorId: string;
  }): Promise<'ok' | 'conflict'> {
    const result = this.#custody
      ? await this.#custody.withLease((lease) => lease.revoke(
        () => this.#apply(input, lease.authority.identity),
        // An account that is already gone was erased by another request (decision 0084).
        (outcome) => outcome !== 'conflict',
      ), { initialize: true, allowBlocked: true })
      : await this.#apply(input, null);
    // The plan of the caller is stale in both cases.
    return result === 'ok' ? 'ok' : 'conflict';
  }

  async #apply(
    input: {
      groupId: string;
      accountId: string;
      ownerAccountId: string | null;
      deletedGroup: boolean;
      actorId: string;
    },
    identity: string | null,
  ): Promise<'ok' | 'conflict' | 'absent'> {
    return withGroup(this.#sequelize, input.groupId, async (transaction) => {
      if (identity === null) {
        await LocalCustomerCustody.assertUnbound(this.#sequelize, transaction);
      } else {
        await LocalCustomerCustody.assertBinding(this.#sequelize, identity, transaction, false);
      }
      await this.#query(transaction, 'SELECT id FROM groups WHERE id = :groupId FOR UPDATE', {
        groupId: input.groupId,
      });
      const members = await this.#members(transaction, input.groupId);
      const decision = deleteAccount({ accountId: input.accountId, members, files: [] });
      const sameGroup = decision.deletedGroup === input.deletedGroup;
      const sameOwner = decision.ownerId === input.ownerAccountId;
      if (!sameGroup || !sameOwner) {
        return await this.#exists(transaction, input.accountId) ? 'conflict' : 'absent';
      }
      if (decision.deletedGroup) {
        await this.#removeGroup(transaction, input.groupId, input.accountId);
      } else if (decision.ownerId !== null) {
        await this.#handOver(transaction, input.groupId, input.accountId, decision.ownerId);
      }
      await this.#audit(transaction, input.actorId, input.accountId, decision.deletedGroup);
      return 'ok';
    });
  }

  /** In any group: an account that accepted an invitation left this one, and was not deleted. */
  async #exists(transaction: Transaction, accountId: string): Promise<boolean> {
    // The role of the customer sees the accounts of one group only. The transaction ends after it.
    await this.#sequelize.query('SET LOCAL ROLE app_auth', { transaction });
    const rows = await this.#query(transaction, 'SELECT 1 FROM accounts WHERE id = :accountId', {
      accountId,
    });
    return rows.length > 0;
  }

  async #members(transaction: Transaction, groupId: string): Promise<OwnedMember[]> {
    const rows = await this.#query(
      transaction,
      `SELECT id, account_id, created_at FROM members
       WHERE group_id = :groupId AND account_id IS NOT NULL`,
      { groupId },
    );
    return (rows as QueryRow[]).map((row) => ({
      memberId: String(row.id),
      accountId: String(row.account_id),
      createdAt: new Date(String(row.created_at)),
    }));
  }

  async #handOver(
    transaction: Transaction,
    groupId: string,
    accountId: string,
    ownerAccountId: string,
  ): Promise<void> {
    await this.#query(
      transaction,
      'UPDATE members SET role = \'partner\' WHERE group_id = :groupId AND role = \'owner\'',
      { groupId },
    );
    await this.#query(
      transaction,
      `UPDATE members SET role = 'owner'
       WHERE group_id = :groupId AND account_id = :ownerAccountId`,
      { groupId, ownerAccountId },
    );
    await this.#query(
      transaction,
      `UPDATE protocols SET member_id = (
         SELECT id FROM members WHERE group_id = :groupId AND account_id = :ownerAccountId
       ) WHERE group_id = :groupId AND member_id = (
         SELECT id FROM members WHERE group_id = :groupId AND account_id = :accountId
       )`,
      { groupId, ownerAccountId, accountId },
    );
    await this.#query(
      transaction,
      'DELETE FROM members WHERE group_id = :groupId AND account_id = :accountId',
      { groupId, accountId },
    );
    await this.#query(
      transaction,
      'DELETE FROM accounts WHERE id = :accountId AND group_id = :groupId',
      { accountId, groupId },
    );
  }

  async #removeGroup(transaction: Transaction, groupId: string, accountId: string): Promise<void> {
    // inventory_items.order_item_id and purchase_order_items.inventory_item_id reference each
    // other, so the link column goes first; the module tables of 012 follow (decision 0025).
    await this.#query(
      transaction,
      'UPDATE inventory_items SET order_item_id = NULL WHERE group_id = :groupId',
      { groupId },
    );
    const tables = [
      'purchase_order_items',
      'purchase_orders',
      'protocol_links',
      'calendar_tokens',
      'group_files',
      'inventory_items',
      'orders',
      'usage_logs',
    ];
    await this.#query(
      transaction,
      `DELETE FROM scheduled_doses WHERE protocol_id IN (
         SELECT id FROM protocols WHERE group_id = :groupId
       )`,
      { groupId },
    );
    await this.#query(transaction, 'DELETE FROM protocols WHERE group_id = :groupId', { groupId });
    await tables.reduce(async (previous, table) => {
      await previous;
      await this.#query(transaction, `DELETE FROM ${table} WHERE group_id = :groupId`, { groupId });
    }, Promise.resolve());
    await this.#query(transaction, 'DELETE FROM invitations WHERE group_id = :groupId', { groupId });
    await this.#query(transaction, 'DELETE FROM members WHERE group_id = :groupId', { groupId });
    await this.#query(
      transaction,
      'DELETE FROM accounts WHERE id = :accountId AND group_id = :groupId',
      { accountId, groupId },
    );
    await this.#query(transaction, 'DELETE FROM groups WHERE id = :groupId', { groupId });
  }

  async #audit(
    transaction: Transaction,
    actorId: string,
    accountId: string,
    deletedGroup: boolean,
  ): Promise<void> {
    const id = randomUUID();
    await this.#query(
      transaction,
      `INSERT INTO audit_events (
         id, operator_id, roles, action, target, before_values, after_values,
         occurred_at, origin, result, correlation_id
       ) VALUES (
         :id, :actorId, :roles, 'account-closed', :accountId, NULL, :after,
         now(), 'api', 'allowed', :id
       )`,
      {
        id,
        actorId,
        accountId,
        roles: JSON.stringify(['account']),
        after: JSON.stringify({ deletedGroup: String(deletedGroup), files: 'none-stored' }),
      },
    );
  }

  async #asOperator<T>(work: (transaction: Transaction) => Promise<T>): Promise<T> {
    return this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_operator', { transaction });
      return work(transaction);
    });
  }

  async #query(
    transaction: Transaction,
    sql: string,
    replacements: Record<string, unknown>,
  ): Promise<unknown[]> {
    const [rows] = await this.#sequelize.query(sql, { replacements, transaction });
    return rows as unknown[];
  }
}
