import BackendError from './backend-error';

/**
 * Builds the canonical order of a product comparison (005/FR-007): alphabetical
 * by slug, so the comparison address is stable and shareable. The reversed order
 * is not canonical and redirects permanently to the canonical address.
 */
export default class ComparisonPair {
  readonly #first: string;

  readonly #second: string;

  constructor(a: string, b: string) {
    if (a === b) {
      throw new BackendError('internal', 'pair.same_product', 'a product cannot be compared with itself');
    }
    this.#first = a < b ? a : b;
    this.#second = a < b ? b : a;
  }

  /** The two slugs in canonical (alphabetical) order. */
  slugs(): [string, string] {
    return [this.#first, this.#second];
  }

  /** The canonical comparison path segment: `<a>-vs-<b>`. */
  route(): string {
    return `${this.#first}-vs-${this.#second}`;
  }

  /** Whether the given order is already the canonical one; the reversed order redirects. */
  static isCanonical(first: string, second: string): boolean {
    return first <= second;
  }
}
