import type { CustomerContext } from './inventory-ports';
import type {
  AnalyteInput, LabAnswer, LabFileStore, LabResultView,
} from './lab-book';
import LabBook, { labContentTypes } from './lab-book';
import type { LabReaderPort } from './lab-reader';
import type { Clock, IdSource } from './ports';
import type { FileGrants } from './progress-book';
import { maxFileBytes } from './progress-book';

/** A lab result proposal lives 5 days (001 §8, decision 0019 item 19). */
export const labProposalLifetimeMs = 5 * 24 * 60 * 60 * 1000;

export type LabProposalSource = 'photo' | 'pdf';

export type LabProposalRecord = {
  id: string;
  memberId: string;
  memberName: string;
  source: LabProposalSource;
  fileId: string;
  fileContentType: string;
  collectedOn: string | null;
  createdAt: Date;
  expiresAt: Date;
};

export interface LabProposalStore {
  memberExists(groupId: string, memberId: string): Promise<boolean>;
  insertProposal(
    groupId: string,
    row: {
      id: string; memberId: string; source: LabProposalSource; fileId: string;
      collectedOn: string | null; createdAt: Date; expiresAt: Date;
    },
    values: AnalyteInput[],
  ): Promise<void>;
  proposals(groupId: string, memberId: string): Promise<LabProposalRecord[]>;
  proposalValues(
    groupId: string,
    proposalIds: string[],
  ): Promise<{ proposalId: string; values: AnalyteInput[] }[]>;
  proposal(
    groupId: string,
    id: string,
  ): Promise<(LabProposalRecord & { values: AnalyteInput[] }) | null>;
  /** Deletes the proposal; the file id comes back for removal or reuse. */
  deleteProposal(groupId: string, id: string): Promise<string | null>;
}

/** The expiry sweep side of the store, run as app_job with no group in scope. */
export interface LabProposalExpiryStore {
  deleteExpired(at: Date): Promise<number>;
}

export type LabProposalView = Omit<LabProposalRecord, 'fileId' | 'fileContentType'> & {
  file: { id: string; contentType: string; url: string };
  values: AnalyteInput[];
};

export type LabProposalPorts = {
  store: LabProposalStore;
  expiry: LabProposalExpiryStore;
  files: LabFileStore;
  grants: FileGrants;
  book: LabBook;
  reader: LabReaderPort;
  ids: IdSource;
  clock: Clock;
};

/**
 * Sealed lab result proposals (001/FR-040, AC-040.2, AC-040.3; decision 0019 item 19). The
 * reading of a file is kept sealed for at most 5 days so the person can finish it later; it
 * is deleted when confirmed, discarded, or expired, and it never counts as customer data
 * before confirmation. A confirmed result records the proposal origin. No course-of-action
 * text anywhere.
 */
export default class LabProposals {
  readonly #store: LabProposalStore;

  readonly #expiry: LabProposalExpiryStore;

  readonly #files: LabFileStore;

  readonly #grants: FileGrants;

  readonly #book: LabBook;

  readonly #reader: LabReaderPort;

  readonly #ids: IdSource;

  readonly #clock: Clock;

  constructor(ports: LabProposalPorts) {
    this.#store = ports.store;
    this.#expiry = ports.expiry;
    this.#files = ports.files;
    this.#grants = ports.grants;
    this.#book = ports.book;
    this.#reader = ports.reader;
    this.#ids = ports.ids;
    this.#clock = ports.clock;
  }

  async list(
    customer: CustomerContext,
    requestedMember?: string,
  ): Promise<LabAnswer<{ memberId: string; proposals: LabProposalView[] }>> {
    const memberId = await this.#member(customer, requestedMember);
    if (!memberId) {
      return { status: 'not_found' };
    }
    const rows = await this.#store.proposals(customer.groupId, memberId);
    const values = await this.#store.proposalValues(customer.groupId, rows.map((row) => row.id));
    return {
      status: 'ok',
      value: {
        memberId,
        proposals: rows.map((row) => this.#view(
          customer,
          row,
          values.find((entry) => entry.proposalId === row.id)?.values ?? [],
        )),
      },
    };
  }

  /** Reads the file and keeps the proposal sealed; nothing becomes a result yet (AC-040.1). */
  async propose(
    customer: CustomerContext,
    input: {
      memberId: string;
      source: LabProposalSource;
      file: { contentType: string; dataBase64: string };
    },
  ): Promise<LabAnswer<LabProposalView>> {
    const memberId = await this.#member(customer, input.memberId);
    if (!memberId) {
      return { status: 'not_found' };
    }
    const checked = LabProposals.#file(input.file, input.source);
    if (checked.status !== 'ok') {
      return checked;
    }
    const reading = this.#reader.read({
      contentType: input.file.contentType,
      bytes: checked.value,
    });
    const now = this.#clock.now();
    const fileId = this.#ids.next();
    await this.#files.saveFile(customer.groupId, {
      id: fileId,
      kind: 'lab_result',
      contentType: input.file.contentType,
      bytes: checked.value,
    });
    const id = this.#ids.next();
    await this.#store.insertProposal(
      customer.groupId,
      {
        id,
        memberId,
        source: input.source,
        fileId,
        collectedOn: reading.collectedOn,
        createdAt: now,
        expiresAt: new Date(now.getTime() + labProposalLifetimeMs),
      },
      reading.values,
    );
    const saved = await this.#one(customer, id);
    return saved.status === 'ok' ? saved : { status: 'not_found' };
  }

  /**
   * Confirming stores the result with the proposal origin and deletes the proposal; the file
   * moves to the result (AC-040.2).
   */
  async confirm(
    customer: CustomerContext,
    id: string,
    input: { collectedOn: string; values: AnalyteInput[] },
  ): Promise<LabAnswer<LabResultView>> {
    const proposal = await this.#store.proposal(customer.groupId, id);
    if (!proposal || !LabProposals.#visible(customer, proposal.memberId)) {
      return { status: 'not_found' };
    }
    const saved = await this.#book.addFromProposal(customer, {
      memberId: proposal.memberId,
      collectedOn: input.collectedOn,
      source: proposal.source,
      fileId: proposal.fileId,
      values: input.values,
    });
    if (saved.status !== 'ok') {
      return saved;
    }
    await this.#store.deleteProposal(customer.groupId, id);
    return saved;
  }

  /** Discarding deletes the proposal and its file; nothing becomes a result. */
  async discard(customer: CustomerContext, id: string): Promise<LabAnswer<null>> {
    const proposal = await this.#store.proposal(customer.groupId, id);
    if (!proposal || !LabProposals.#visible(customer, proposal.memberId)) {
      return { status: 'not_found' };
    }
    const fileId = await this.#store.deleteProposal(customer.groupId, id);
    if (fileId) {
      await this.#files.deleteFiles(customer.groupId, [fileId]);
    }
    return { status: 'ok', value: null };
  }

  /** The scheduled expiry (002/FR-022): expired proposals and their files go away (AC-040.3). */
  sweep(): Promise<number> {
    return this.#expiry.deleteExpired(this.#clock.now());
  }

  async #one(customer: CustomerContext, id: string): Promise<LabAnswer<LabProposalView>> {
    const proposal = await this.#store.proposal(customer.groupId, id);
    if (!proposal) {
      return { status: 'not_found' };
    }
    return { status: 'ok', value: this.#view(customer, proposal, proposal.values) };
  }

  async #member(customer: CustomerContext, requested?: string): Promise<string | null> {
    const memberId = customer.role === 'owner' && requested ? requested : customer.memberId;
    return await this.#store.memberExists(customer.groupId, memberId) ? memberId : null;
  }

  static #visible(customer: CustomerContext, memberId: string): boolean {
    return customer.role === 'owner' || memberId === customer.memberId;
  }

  #view(
    customer: CustomerContext,
    row: LabProposalRecord,
    values: AnalyteInput[],
  ): LabProposalView {
    return {
      id: row.id,
      memberId: row.memberId,
      memberName: row.memberName,
      source: row.source,
      collectedOn: row.collectedOn,
      createdAt: row.createdAt,
      expiresAt: row.expiresAt,
      file: {
        id: row.fileId,
        contentType: row.fileContentType,
        url: `/v1/app/files/${row.fileId}?grant=${encodeURIComponent(
          this.#grants.issue(customer.groupId, row.fileId),
        )}`,
      },
      values,
    };
  }

  static #file(
    input: { contentType: string; dataBase64: string },
    source: LabProposalSource,
  ): LabAnswer<Buffer> {
    const allowed: readonly string[] = source === 'pdf' ? ['application/pdf'] : labContentTypes;
    if (!allowed.includes(input.contentType)) {
      return { status: 'refused', code: 'file_type' };
    }
    const bytes = Buffer.from(input.dataBase64, 'base64');
    if (bytes.length === 0 || bytes.length > maxFileBytes) {
      return { status: 'refused', code: 'file_too_large' };
    }
    return { status: 'ok', value: bytes };
  }
}
