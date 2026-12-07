/** The food snapshot file was not found; the import failed before any write (008/FR-018). */
export default class MissingSnapshotFile extends Error {
  constructor(path: string) {
    super(`food snapshot file not found: ${path} (008/FR-018)`);
    this.name = 'MissingSnapshotFile';
  }
}
