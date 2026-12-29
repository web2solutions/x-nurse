import { describe, expect, it } from 'bun:test';
import { Database } from 'bun:sqlite';
// The isolated panel client shares this exact model with its tooling proof.
// eslint-disable-next-line import/no-relative-packages
import ChartData from '../../../infra/server/panel/client/components/UI/chart-data.ts';
import type { Point } from '../../../infra/server/panel/history.ts';
import History from '../../../infra/server/panel/history.ts';

describe('040/AC-003.3, T-017: complete accessible chart data', () => {
  it('exposes every value across all pages, beyond 200 points', () => {
    const points = Array.from({ length: 361 }, (_, index): Point => [index * 60_000, index, index]);
    const data = new ChartData([{ key: 'cpu', points }]);
    expect(data.times).toHaveLength(361);
    const all = Array.from({ length: data.pages(50) }, (_, page) => data.page(page, 50)).flat();
    expect(all).toHaveLength(361);
    expect(new Set(all).size).toBe(361);
    expect(all[0]).toBe(360 * 60_000);
    expect(all.at(-1)).toBe(0);
    all.forEach((at) => expect(data.at('cpu', at)).toEqual(points[at / 60_000] ?? null));
  });

  it('uses the union of timestamps and keeps absent values absent instead of borrowing a nearby point', () => {
    const data = new ChartData([
      { key: 'cpu0', points: [[0, 0, 0], [120_000, 10, 15]] },
      { key: 'cpu1', points: [[60_000, 20, 30], [120_000, 40, 50]] },
      { key: 'cpu2', points: [] },
    ]);
    expect(data.times).toEqual([0, 60_000, 120_000]);
    expect(data.page(0, 50)).toEqual([120_000, 60_000, 0]);
    expect(data.at('cpu0', 60_000)).toBeNull();
    expect(data.at('cpu1', 0)).toBeNull();
    expect(data.at('cpu2', 120_000)).toBeNull();
    expect(data.at('cpu0', 0)).toEqual([0, 0, 0]);
  });

  it('clamps an obsolete page after a period or selected series changes', () => {
    const data = new ChartData([{ key: 'cpu0', points: [[0, 10, 10]] }]);
    expect(data.pages(50)).toBe(1);
    expect(data.page(20, 50)).toEqual([0]);
    const empty = new ChartData([]);
    expect(empty.pages(50)).toBe(1);
    expect(empty.page(0, 50)).toEqual([]);
  });

  it('uses the same half-open period in the actual persisted history (AC-003.3)', () => {
    const file = new Database(':memory:', { strict: true });
    const history = new History(file);
    history.keep(180_000, { cpu: 25 });
    history.keep(240_000, { cpu: 75 });
    history.flush();
    expect(history.read(['cpu'], 180_000, 240_000).lines.cpu).toEqual([[180_000, 25, 25]]);
    file.close();
  });
});
