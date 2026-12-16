import type {
  AnalyteInput,
  LabProposalExpiryStore,
  LabProposalRecord,
  LabProposalSource,
  LabProposalStore,
} from '@x-nurse/application';
import type { Sequelize, Transaction } from 'sequelize';
import { withGroup } from './group-access';
import HealthFieldVault from './health-field-vault';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

type ProposalRow = {
  id: string; member_id: string; member_name: string; source: LabProposalSource;
  file_id: string; file_content_type: string; collected_on: string | null;
  payload_sealed: string; created_at: Date; expires_at: Date;
};

/**
 * Lab result proposals on Postgres (001/FR-040, decision 0019 item 19). The proposed values
 * are one sealed payload, like the other health fields (002/T-114, 001/NFR-001). Customer
 * work runs group-scoped as app_customer; the expiry sweep runs as app_job, whose policies
 * reach only expired rows and their files. app_operator has no privilege on the table, so an
 * operator reads a proposal only through a reveal (decision 0019 item 10).
 */
export default class PostgresLabProposalStore implements LabProposalStore, LabProposalExpiryStore {
  readonly #sequelize: Sequelize;

  readonly #vault: HealthFieldVault;

  constructor(sequelize: Sequelize, vault: HealthFieldVault) {
    this.#sequelize = sequelize;
    this.#vault = vault;
  }

  memberExists(groupId: string, memberId: string): Promise<boolean> {
    return withGroup(this.#sequelize, groupId, async (transaction) => {
      const rows = await this.#query(
        transaction,
        'SELECT id FROM members WHERE id = :memberId AND active = true',
        { memberId },
      );
      return rows.length === 1;
    });
  }

  async insertProposal(
    groupId: string,
    row: {
      id: string; memberId: string; source: LabProposalSource; fileId: string;
      collectedOn: string | null; createdAt: Date; expiresAt: Date;
    },
    values: AnalyteInput[],
  ): Promise<void> {
    await withGroup(this.#sequelize, groupId, (transaction) => this.#query(
      transaction,
      `INSERT INTO lab_result_proposals
         (id, group_id, member_id, source, file_id, collected_on, payload_sealed, created_at, expires_at)
       VALUES (:id, :groupId, :memberId, :source, :fileId, CAST(:collectedOn AS date),
         :payload, :createdAt, :expiresAt)`,
      {
        ...row,
        groupId,
        payload: this.#vault.seal(JSON.stringify(values)),
      },
    ));
  }

  async proposals(groupId: string, memberId: string): Promise<LabProposalRecord[]> {
    const rows = await withGroup(this.#sequelize, groupId, (transaction) => this.#query(
      transaction,
      `${PostgresLabProposalStore.#select}
       WHERE p.member_id = :memberId
       ORDER BY p.created_at DESC`,
      { memberId },
    )) as ProposalRow[];
    return rows.map((row) => PostgresLabProposalStore.#map(row));
  }

  async proposalValues(
    groupId: string,
    proposalIds: string[],
  ): Promise<{ proposalId: string; values: AnalyteInput[] }[]> {
    if (proposalIds.length === 0) {
      return [];
    }
    const rows = await withGroup(this.#sequelize, groupId, (transaction) => this.#query(
      transaction,
      'SELECT id, payload_sealed FROM lab_result_proposals WHERE id IN (:proposalIds)',
      { proposalIds },
    )) as { id: string; payload_sealed: string }[];
    return rows.map((row) => ({ proposalId: row.id, values: this.#open(row.payload_sealed) }));
  }

  async proposal(
    groupId: string,
    id: string,
  ): Promise<(LabProposalRecord & { values: AnalyteInput[] }) | null> {
    if (!uuid.test(id)) {
      return null;
    }
    const rows = await withGroup(this.#sequelize, groupId, (transaction) => this.#query(
      transaction,
      `${PostgresLabProposalStore.#select} WHERE p.id = :id`,
      { id },
    )) as ProposalRow[];
    const row = rows[0];
    return row
      ? { ...PostgresLabProposalStore.#map(row), values: this.#open(row.payload_sealed) }
      : null;
  }

  async deleteProposal(groupId: string, id: string): Promise<string | null> {
    if (!uuid.test(id)) {
      return null;
    }
    return withGroup(this.#sequelize, groupId, async (transaction) => {
      const removed = await this.#query(
        transaction,
        'DELETE FROM lab_result_proposals WHERE id = :id RETURNING file_id',
        { id },
      ) as { file_id: string }[];
      return removed[0]?.file_id ?? null;
    });
  }

  /**
   * The expiry sweep (AC-040.3): deleting the files cascades to their proposals
   * (file_id REFERENCES group_files ON DELETE CASCADE), so one delete does both. The app_job
   * policies limit the delete to the files of expired proposals.
   */
  async deleteExpired(at: Date): Promise<number> {
    return this.#sequelize.transaction(async (transaction) => {
      await this.#sequelize.query('SET LOCAL ROLE app_job', { transaction });
      const expired = await this.#query(
        transaction,
        'SELECT id, file_id FROM lab_result_proposals WHERE expires_at <= :at',
        { at },
      ) as { id: string; file_id: string }[];
      if (expired.length === 0) {
        return 0;
      }
      await this.#query(
        transaction,
        'DELETE FROM group_files WHERE id IN (:fileIds)',
        { fileIds: expired.map((row) => row.file_id) },
      );
      return expired.length;
    });
  }

  static readonly #select = `SELECT p.id, p.member_id, m.name AS member_name, p.source,
       p.file_id, f.content_type AS file_content_type,
       to_char(p.collected_on, 'YYYY-MM-DD') AS collected_on, p.payload_sealed,
       p.created_at, p.expires_at
     FROM lab_result_proposals p
     JOIN members m ON m.id = p.member_id
     JOIN group_files f ON f.id = p.file_id`;

  static #map(row: ProposalRow): LabProposalRecord {
    return {
      id: row.id,
      memberId: row.member_id,
      memberName: row.member_name,
      source: row.source,
      fileId: row.file_id,
      fileContentType: row.file_content_type,
      collectedOn: row.collected_on,
      createdAt: row.created_at,
      expiresAt: row.expires_at,
    };
  }

  #open(payload: string): AnalyteInput[] {
    const parsed: unknown = JSON.parse(this.#vault.open(payload));
    return Array.isArray(parsed) ? parsed as AnalyteInput[] : [];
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
