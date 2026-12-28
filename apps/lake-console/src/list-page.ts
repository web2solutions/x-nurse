export const listPageSize = 50;

export function pageSlice<T>(rows: T[], page: number, total: number): ListPageSlice<T> {
  const pages = total === 0 ? 1 : Math.ceil(total / listPageSize);
  const current = Math.min(Math.max(page, 0), pages - 1);
  const from = total === 0 ? 0 : current * listPageSize + 1;
  const to = current * listPageSize + rows.length;
  return {
    rows, page: current, pages, shown: rows.length, total, from, to,
  };
}

export type ListPageSlice<T> = {
  rows: T[];
  page: number;
  pages: number;
  shown: number;
  total: number;
  from: number;
  to: number;
};

/** Pages a console list at 50 rows and reports the shown count of the total. */
export default class ListPage<T> {
  public constructor(
    private readonly rows: readonly T[],
    private readonly page: number,
  ) {}

  public slice(): ListPageSlice<T> {
    const total = this.rows.length;
    const pages = total === 0 ? 1 : Math.ceil(total / listPageSize);
    const current = Math.min(Math.max(this.page, 0), pages - 1);
    const start = current * listPageSize;
    const pageRows = this.rows.slice(start, start + listPageSize);
    const from = total === 0 ? 0 : start + 1;
    const to = start + pageRows.length;
    return {
      rows: pageRows,
      page: current,
      pages,
      shown: pageRows.length,
      total,
      from,
      to,
    };
  }

  public static shownOf(from: number, to: number, total: number): string {
    return `Mostrando ${from}–${to} de ${total}`;
  }
}
