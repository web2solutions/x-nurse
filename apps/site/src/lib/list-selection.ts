/** Explicit native form submissions alone use the approved dynamic list exception. */
export default class ListSelection {
  /** One browser address, retaining the first occurrence even when it is empty. */
  static query(search: string): Record<string, string> {
    return Object.fromEntries([...new URLSearchParams(search)].reverse());
  }

  static read(params: Record<string, string | string[] | undefined>): Record<string, string> {
    if (params.sem_scripts !== '1') return {};
    return Object.fromEntries(Object.entries(params).flatMap(([key, value]) => {
      const first = Array.isArray(value) ? value[0] : value;
      return first === undefined ? [] : [[key, first]];
    }));
  }
}
