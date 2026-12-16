/** A PubChem failure that is not a miss. Do not cache it as an empty chemistry gap. */
export default class ChemistryLookupError extends Error {
  constructor(slug: string, detail: string) {
    super(`${slug}: PubChem lookup failed (${detail})`);
    this.name = 'ChemistryLookupError';
  }
}
