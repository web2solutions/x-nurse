/** A source failure that is not a miss. Do not cache it as an empty fact. */
export default class SourceLookupError extends Error {
  constructor(slug: string, detail: string) {
    super(`${slug}: source lookup failed (${detail})`);
    this.name = 'SourceLookupError';
  }
}
