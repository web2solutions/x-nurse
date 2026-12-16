import type { CustomerContext } from './inventory-ports';
import type { Clock, IdSource } from './ports';
import type { FileGrants } from './progress-book';
import { maxFileBytes } from './progress-book';

/** Ports and rules of the Exames module (012/FR-020, FR-021; 001/FR-040). */

export const labSources = ['photo', 'pdf', 'typed'] as const;
export type LabSource = (typeof labSources)[number];

export const labContentTypes = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'] as const;

/** Total testosterone accepts only these units (001/FR-040). */
export const testosteroneUnits = ['ng/dL', 'ng/mL', 'nmol/L'] as const;

export type AnalyteInput = { analyte: string; value: string; unit: string };

export type LabValue = AnalyteInput & { position: number };

/** 001 §8: typed, or confirmed from an automatic proposal. */
export type LabOrigin = 'typed' | 'proposal';

export type LabRow = {
  id: string;
  memberId: string;
  memberName: string;
  collectedOn: string;
  source: LabSource;
  origin: LabOrigin;
  fileId: string | null;
  fileContentType: string | null;
  createdAt: Date;
};

export interface LabStore {
  memberExists(groupId: string, memberId: string): Promise<boolean>;
  insertResult(
    groupId: string,
    row: {
      id: string; memberId: string; collectedOn: string; source: LabSource;
      origin: LabOrigin; fileId: string | null; createdAt: Date;
    },
    values: LabValue[],
  ): Promise<void>;
  results(groupId: string, memberId: string): Promise<LabRow[]>;
  result(groupId: string, id: string): Promise<LabRow | null>;
  values(groupId: string, resultIds: string[]): Promise<(LabValue & { resultId: string })[]>;
  replaceValues(groupId: string, resultId: string, values: LabValue[]): Promise<boolean>;
  /** Deletes the result and its values; the file id comes back for removal. */
  deleteResult(groupId: string, id: string): Promise<string | null>;
}

export interface LabFileStore {
  saveFile(
    groupId: string,
    file: { id: string; kind: 'lab_result'; contentType: string; bytes: Buffer },
  ): Promise<void>;
  deleteFiles(groupId: string, ids: string[]): Promise<void>;
}

export type LabResultView = LabRow & {
  file: { id: string; contentType: string; url: string } | null;
  values: AnalyteInput[];
};

export type LabAnswer<T> =
  | { status: 'ok'; value: T }
  | { status: 'not_found' }
  | { status: 'refused'; code: 'unit_not_allowed' | 'file_too_large' | 'file_type' };

/** The analyte names the testosterone unit rule applies to (typed by the person). */
const testosteroneNames = ['total testosterone', 'testosterona total'];

/**
 * Lab results (012/FR-020, FR-021). Any analyte is accepted with a value and a unit; total
 * testosterone accepts only its three units. The module never writes a course of action.
 */
export default class LabBook {
  readonly #store: LabStore;

  readonly #files: LabFileStore;

  readonly #grants: FileGrants;

  readonly #ids: IdSource;

  readonly #clock: Clock;

  constructor(
    store: LabStore,
    files: LabFileStore,
    grants: FileGrants,
    ids: IdSource,
    clock: Clock,
  ) {
    this.#store = store;
    this.#files = files;
    this.#grants = grants;
    this.#ids = ids;
    this.#clock = clock;
  }

  async list(
    customer: CustomerContext,
    requestedMember?: string,
  ): Promise<LabAnswer<{ memberId: string; results: LabResultView[] }>> {
    const memberId = await this.#member(customer, requestedMember);
    if (!memberId) {
      return { status: 'not_found' };
    }
    const rows = await this.#store.results(customer.groupId, memberId);
    const values = await this.#store.values(customer.groupId, rows.map((row) => row.id));
    return {
      status: 'ok',
      value: {
        memberId,
        results: rows.map((row) => this.#view(customer, row, values)),
      },
    };
  }

  async one(customer: CustomerContext, id: string): Promise<LabAnswer<LabResultView>> {
    const row = await this.#store.result(customer.groupId, id);
    if (!row || !LabBook.#visible(customer, row.memberId)) {
      return { status: 'not_found' };
    }
    const values = await this.#store.values(customer.groupId, [row.id]);
    return { status: 'ok', value: this.#view(customer, row, values) };
  }

  async add(
    customer: CustomerContext,
    input: {
      memberId: string;
      collectedOn: string;
      source: LabSource;
      values: AnalyteInput[];
      file?: { contentType: string; dataBase64: string } | null | undefined;
    },
  ): Promise<LabAnswer<LabResultView>> {
    const memberId = await this.#member(customer, input.memberId);
    if (!memberId) {
      return { status: 'not_found' };
    }
    const badUnit = LabBook.#badUnit(input.values);
    if (badUnit) {
      return { status: 'refused', code: 'unit_not_allowed' };
    }
    let fileId: string | null = null;
    if (input.source !== 'typed' || input.file) {
      if (!input.file) {
        return { status: 'refused', code: 'file_type' };
      }
      const checked = LabBook.#file(input.file, input.source);
      if (checked.status !== 'ok') {
        return checked;
      }
      fileId = this.#ids.next();
      await this.#files.saveFile(customer.groupId, {
        id: fileId,
        kind: 'lab_result',
        contentType: input.file.contentType,
        bytes: checked.value,
      });
    }
    const id = this.#ids.next();
    await this.#store.insertResult(
      customer.groupId,
      {
        id,
        memberId,
        collectedOn: input.collectedOn,
        source: input.source,
        origin: 'typed',
        fileId,
        createdAt: this.#clock.now(),
      },
      input.values.map((value, position) => ({ ...value, position })),
    );
    const saved = await this.one(customer, id);
    return saved.status === 'ok' ? saved : { status: 'not_found' };
  }

  /**
   * Confirms a proposal (001/FR-040, decision 0019 item 19): the result keeps the proposal's
   * already stored file and records its origin. Only LabProposals calls this.
   */
  async addFromProposal(
    customer: CustomerContext,
    input: {
      memberId: string;
      collectedOn: string;
      source: LabSource;
      fileId: string;
      values: AnalyteInput[];
    },
  ): Promise<LabAnswer<LabResultView>> {
    const memberId = await this.#member(customer, input.memberId);
    if (!memberId) {
      return { status: 'not_found' };
    }
    if (LabBook.#badUnit(input.values)) {
      return { status: 'refused', code: 'unit_not_allowed' };
    }
    const id = this.#ids.next();
    await this.#store.insertResult(
      customer.groupId,
      {
        id,
        memberId,
        collectedOn: input.collectedOn,
        source: input.source,
        origin: 'proposal',
        fileId: input.fileId,
        createdAt: this.#clock.now(),
      },
      input.values.map((value, position) => ({ ...value, position })),
    );
    const saved = await this.one(customer, id);
    return saved.status === 'ok' ? saved : { status: 'not_found' };
  }

  async edit(
    customer: CustomerContext,
    id: string,
    input: { values: AnalyteInput[] },
  ): Promise<LabAnswer<LabResultView>> {
    const row = await this.#store.result(customer.groupId, id);
    if (!row || !LabBook.#visible(customer, row.memberId)) {
      return { status: 'not_found' };
    }
    if (LabBook.#badUnit(input.values)) {
      return { status: 'refused', code: 'unit_not_allowed' };
    }
    await this.#store.replaceValues(
      customer.groupId,
      id,
      input.values.map((value, position) => ({ ...value, position })),
    );
    return this.one(customer, id);
  }

  /** Deleting removes the result, its analytes, and its file (012/AC-020.3). */
  async remove(customer: CustomerContext, id: string): Promise<LabAnswer<null>> {
    const row = await this.#store.result(customer.groupId, id);
    if (!row || !LabBook.#visible(customer, row.memberId)) {
      return { status: 'not_found' };
    }
    const fileId = await this.#store.deleteResult(customer.groupId, id);
    if (fileId) {
      await this.#files.deleteFiles(customer.groupId, [fileId]);
    }
    return { status: 'ok', value: null };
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
    row: LabRow,
    values: (LabValue & { resultId: string })[],
  ): LabResultView {
    return {
      ...row,
      file: row.fileId && row.fileContentType
        ? {
          id: row.fileId,
          contentType: row.fileContentType,
          url: `/v1/app/files/${row.fileId}?grant=${encodeURIComponent(
            this.#grants.issue(customer.groupId, row.fileId),
          )}`,
        }
        : null,
      values: values
        .filter((value) => value.resultId === row.id)
        .sort((a, b) => a.position - b.position)
        .map(({ analyte, value, unit }) => ({ analyte, value, unit })),
    };
  }

  static #badUnit(values: AnalyteInput[]): boolean {
    return values.some((entry) => {
      const name = entry.analyte.trim().toLowerCase().replace(/\s+/gu, ' ');
      return testosteroneNames.includes(name)
        && !(testosteroneUnits as readonly string[]).includes(entry.unit);
    });
  }

  static #file(
    input: { contentType: string; dataBase64: string },
    source: LabSource,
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
