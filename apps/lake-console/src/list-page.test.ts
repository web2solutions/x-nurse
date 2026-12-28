import { describe, expect, test } from 'bun:test';
import ListPage from './list-page';

describe('039/FR-031 list paging', () => {
  test('039/AC-031.1 more than 50 rows show the first page of 50', () => {
    const rows = Array.from({ length: 51 }, (_, index) => index + 1);
    const first = new ListPage(rows, 0).slice();
    expect(first.rows).toHaveLength(50);
    expect(first.total).toBe(51);
    expect(ListPage.shownOf(first.from, first.to, first.total)).toBe('Mostrando 1–50 de 51');
    const second = new ListPage(rows, 1).slice();
    expect(second.rows).toEqual([51]);
    expect(ListPage.shownOf(second.from, second.to, second.total)).toBe('Mostrando 51–51 de 51');
  });
});
