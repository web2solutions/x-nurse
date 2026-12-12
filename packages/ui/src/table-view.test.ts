import { describe, expect, it } from 'bun:test';
import TableView from './table-view';

type Row = { name: string; count: number | null; at?: Date | undefined; on?: boolean };

const rows: [Row, Row, Row, Row, Row] = [
  {
    name: 'Beta', count: 2, at: new Date('2026-12-02'), on: true,
  },
  {
    name: 'alfa', count: null, at: new Date('invalid'), on: false,
  },
  { name: 'Gama 10', count: 10, on: true },
  { name: 'Gama 9', count: Number.NaN, at: new Date('2026-12-01') },
  { name: '', count: 1, at: new Date('2026-12-03') },
];

const view = new TableView(rows, (row, key) => row[key as keyof Row]);

describe('TableView', () => {
  it('cycles a column through ascending, descending, and off', () => {
    expect(TableView.nextSort(null, 'name')).toEqual({ key: 'name', direction: 'ascending' });
    expect(TableView.nextSort({ key: 'name', direction: 'ascending' }, 'name'))
      .toEqual({ key: 'name', direction: 'descending' });
    expect(TableView.nextSort({ key: 'name', direction: 'descending' }, 'name')).toBeNull();
    expect(TableView.nextSort({ key: 'name', direction: 'descending' }, 'count'))
      .toEqual({ key: 'count', direction: 'ascending' });
  });

  it('keeps the loaded order without a sort and never changes the input', () => {
    expect(view.sorted(null).map((row) => row.name)).toEqual(['Beta', 'alfa', 'Gama 10', 'Gama 9', '']);
    view.sorted({ key: 'name', direction: 'descending' });
    expect(rows[0]!.name).toBe('Beta');
  });

  it('sorts text without case and with numbers in natural order, empty text last', () => {
    expect(view.sorted({ key: 'name', direction: 'ascending' }).map((row) => row.name))
      .toEqual(['alfa', 'Beta', 'Gama 9', 'Gama 10', '']);
    expect(view.sorted({ key: 'name', direction: 'descending' }).map((row) => row.name))
      .toEqual(['Gama 10', 'Gama 9', 'Beta', 'alfa', '']);
  });

  it('puts absent and invalid numbers and dates last in both directions', () => {
    expect(view.sorted({ key: 'count', direction: 'ascending' }).map((row) => row.count))
      .toEqual([1, 2, 10, null, Number.NaN]);
    expect(view.sorted({ key: 'count', direction: 'descending' }).map((row) => row.count))
      .toEqual([10, 2, 1, null, Number.NaN]);
    expect(view.sorted({ key: 'at', direction: 'descending' }).map((row) => row.name))
      .toEqual(['', 'Beta', 'Gama 9', 'alfa', 'Gama 10']);
  });

  it('sorts booleans with true after false when ascending', () => {
    expect(view.sorted({ key: 'on', direction: 'ascending' }).map((row) => row.on))
      .toEqual([false, true, true, undefined, undefined]);
  });

  it('pages the sorted rows and reports the range shown', () => {
    expect(view.page({ key: 'count', direction: 'ascending' }, 2, 2)).toEqual({
      rows: [rows[2], rows[1]], page: 2, pages: 3, total: 5, first: 3, last: 4,
    });
  });

  it('clamps a page outside the range and answers an empty table with one empty page', () => {
    expect(view.page(null, 9, 2).page).toBe(3);
    expect(view.page(null, 0, 2).page).toBe(1);
    expect(view.page(null, Number.NaN, 2).page).toBe(1);
    expect(new TableView<Row>([], () => null).page(null, 1, 10)).toEqual({
      rows: [], page: 1, pages: 1, total: 0, first: 0, last: 0,
    });
  });

  it('refuses a page size that is not a positive integer', () => {
    expect(() => view.page(null, 1, 0)).toThrow(RangeError);
    expect(() => view.page(null, 1, 2.5)).toThrow(RangeError);
  });
});
