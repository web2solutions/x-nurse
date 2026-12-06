/**
 * The food snapshot file is not a list of valid rows; the import failed
 * before any write (008/FR-018).
 */
export default class InvalidSnapshotFile extends Error {
  constructor(detail: string) {
    super(`food snapshot file is invalid: ${detail} (008/FR-018)`);
    this.name = 'InvalidSnapshotFile';
  }
}
