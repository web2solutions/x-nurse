import { BackendError } from '@x-nurse/domain';

/**
 * The food snapshot file is not a list of valid rows; the import failed
 * before any write (008/FR-018).
 */
export default class InvalidSnapshotFile extends BackendError {
  override readonly name = 'InvalidSnapshotFile';

  constructor(detail: string) {
    super('internal', 'foods.snapshot_invalid', `food snapshot file is invalid: ${detail} (008/FR-018)`);
  }
}
