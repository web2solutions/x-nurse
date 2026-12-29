import { BackendError } from '@x-nurse/domain';

/** The food snapshot file was not found; the import failed before any write (008/FR-018). */
export default class MissingSnapshotFile extends BackendError {
  override readonly name = 'MissingSnapshotFile';

  constructor(path: string) {
    super('internal', 'foods.snapshot_missing', `food snapshot file not found: ${path} (008/FR-018)`);
  }
}
