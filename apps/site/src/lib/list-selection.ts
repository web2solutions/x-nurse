/** The parameters of one browser address, read in the browser (039/FR-005). */
export default class ListSelection {
  /** One browser address, retaining the first occurrence even when it is empty. */
  static query(search: string): Record<string, string> {
    return Object.fromEntries([...new URLSearchParams(search)].reverse());
  }
}
