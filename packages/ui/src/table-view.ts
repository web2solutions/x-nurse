export type SortDirection = 'ascending' | 'descending';

export type TableSort = { key: string; direction: SortDirection };

export type TablePage<Row> = {
  rows: Row[];
  /** 1-based page actually shown, after clamping to the available pages. */
  page: number;
  pages: number;
  total: number;
  /** 1-based index of the first row shown; 0 when there are no rows. */
  first: number;
  last: number;
};

type SortValue = string | number | boolean | Date | null | undefined;

/**
 * Sorting and paging of rows already loaded on a backoffice screen. Server-paged screens pass
 * their own page and skip this. Values that are absent always sort last, in either direction,
 * so an operator never has to page past empty cells to reach the data.
 */
export default class TableView<Row> {
  readonly #rows: readonly Row[];

  readonly #value: (row: Row, key: string) => SortValue;

  constructor(rows: readonly Row[], value: (row: Row, key: string) => SortValue) {
    this.#rows = rows;
    this.#value = value;
  }

  /** The next sort when the operator activates a column header: ascending, descending, off. */
  static nextSort(current: TableSort | null, key: string): TableSort | null {
    if (current?.key !== key) {
      return { key, direction: 'ascending' };
    }
    return current.direction === 'ascending' ? { key, direction: 'descending' } : null;
  }

  sorted(sort: TableSort | null): Row[] {
    const rows = [...this.#rows];
    if (!sort) {
      return rows;
    }
    const sign = sort.direction === 'ascending' ? 1 : -1;
    return rows.sort((left, right) => {
      const a = TableView.#comparable(this.#value(left, sort.key));
      const b = TableView.#comparable(this.#value(right, sort.key));
      if (a === null || b === null) {
        if (a === b) {
          return 0;
        }
        return a === null ? 1 : -1;
      }
      if (typeof a === 'string' && typeof b === 'string') {
        return sign * a.localeCompare(b, 'pt-BR', { sensitivity: 'base', numeric: true });
      }
      return sign * (Number(a) - Number(b));
    });
  }

  page(sort: TableSort | null, page: number, size: number): TablePage<Row> {
    if (!Number.isInteger(size) || size < 1) {
      throw new RangeError('page size must be a positive integer');
    }
    const rows = this.sorted(sort);
    const total = rows.length;
    const pages = Math.max(1, Math.ceil(total / size));
    const current = Math.min(Math.max(1, Math.trunc(page) || 1), pages);
    const start = (current - 1) * size;
    const shown = rows.slice(start, start + size);
    return {
      rows: shown,
      page: current,
      pages,
      total,
      first: total === 0 ? 0 : start + 1,
      last: start + shown.length,
    };
  }

  static #comparable(value: SortValue): string | number | null {
    if (value === null || value === undefined || value === '') {
      return null;
    }
    if (value instanceof Date) {
      return Number.isNaN(value.getTime()) ? null : value.getTime();
    }
    if (typeof value === 'boolean') {
      return value ? 1 : 0;
    }
    if (typeof value === 'number') {
      return Number.isNaN(value) ? null : value;
    }
    return value;
  }
}
