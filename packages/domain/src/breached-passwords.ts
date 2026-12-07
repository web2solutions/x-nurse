/**
 * Offline check of 002/FR-027, AC-027.1: a password on the list of the 100,000 most
 * common breached passwords is refused. The digest function arrives through the
 * constructor (node:crypto in the composition root, a stub in tests), so this class
 * stays free of platform crypto. The hashes arrive sorted, so the lookup is a binary
 * search over ~100k entries instead of a set the size of the list.
 */
export type Sha1Hex = (text: string) => string;

export default class BreachedPasswords {
  readonly #sha1: Sha1Hex;

  readonly #hashes: readonly string[];

  constructor(sortedHashes: readonly string[], sha1: Sha1Hex) {
    this.#hashes = sortedHashes;
    this.#sha1 = sha1;
  }

  /** True when the password's SHA-1 is on the breached list. */
  isBreached(password: string): boolean {
    const digest = this.#sha1(password);
    let low = 0;
    let high = this.#hashes.length - 1;
    while (low <= high) {
      const mid = Math.floor((low + high) / 2);
      const current = this.#hashes[mid]!;
      if (current === digest) {
        return true;
      }
      if (current < digest) {
        low = mid + 1;
      } else {
        high = mid - 1;
      }
    }
    return false;
  }
}
