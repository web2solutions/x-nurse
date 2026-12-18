import {
  FoodImporter,
  type ExistingFoodState,
  type ImportPlan,
  type ImportReport,
  type PublishedValues,
  type SnapshotFoodRow,
} from '@x-nurse/domain';
import InvalidSnapshotFile from './invalid-snapshot-file';
import MissingSnapshotFile from './missing-snapshot-file';

/**
 * The only input of the food import: a snapshot file on disk (008/FR-018).
 * There is deliberately no network port and no model port on this use case.
 */
export interface SnapshotFilePort {
  read(path: string): Promise<string>;
}

/** Applies one import plan in a single all-or-nothing write (006/FR-021). */
export interface FoodImportStore {
  existingFoods(): Promise<ExistingFoodState[]>;
  /** The published table values that win over the snapshot (015/FR-007). */
  publishedValues(): Promise<PublishedValues>;
  apply(plan: ImportPlan): Promise<void>;
}

export type ImportOutcome = {
  readonly status: 'ok';
  readonly report: ImportReport;
  readonly upserts: number;
};

/**
 * Wires the FoodImporter to a file port only (008/FR-018, T-034). A missing
 * file fails the run before any write; the running product never connects to
 * an outside source and never calls a model to fill a food.
 */
export default class ImportFoodsFromFile {
  private readonly file: SnapshotFilePort;

  private readonly store: FoodImportStore;

  constructor(file: SnapshotFilePort, store: FoodImportStore) {
    this.file = file;
    this.store = store;
  }

  async run(path: string): Promise<ImportOutcome> {
    let text: string;
    try {
      text = await this.file.read(path);
    } catch {
      throw new MissingSnapshotFile(path);
    }
    let rows: unknown;
    try {
      rows = JSON.parse(text);
    } catch {
      throw new InvalidSnapshotFile('not JSON');
    }
    if (!Array.isArray(rows)) {
      throw new InvalidSnapshotFile('the root must be a list of rows');
    }
    rows.forEach((row) => ImportFoodsFromFile.assertRow(row));
    const plan = FoodImporter.plan(
      rows as readonly SnapshotFoodRow[],
      await this.store.existingFoods(),
      await this.store.publishedValues(),
    );
    await this.store.apply(plan);
    return { status: 'ok', report: plan.report, upserts: plan.upserts.length };
  }

  private static assertRow(row: unknown): void {
    if (row === null || typeof row !== 'object' || Array.isArray(row)) {
      throw new InvalidSnapshotFile('a row must be an object');
    }
    const record = row as Record<string, unknown>;
    if (typeof record.sourceId !== 'string' || record.sourceId.trim() === '') {
      throw new InvalidSnapshotFile('a row is missing its stable source id');
    }
    if (typeof record.category !== 'string' || record.category.trim() === '') {
      throw new InvalidSnapshotFile(`row ${String(record.sourceId)} is missing its category`);
    }
    const { nutrients } = record;
    if (nutrients === null || typeof nutrients !== 'object' || Array.isArray(nutrients)) {
      throw new InvalidSnapshotFile(`row ${String(record.sourceId)} has no nutrient map`);
    }
  }
}
