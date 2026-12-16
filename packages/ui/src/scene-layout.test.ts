import { describe, expect, it } from 'bun:test';
import {
  STRAND_LIMIT, chainPoints, curtainPoints, curtainRadius, frontOf, turnTo,
} from './scene-layout';

const span = (values: number[]) => Math.max(...values) - Math.min(...values);

describe('scene layout (005/FR-028)', () => {
  it('places one bead per residue without two beads in the same place', () => {
    [2, 15, 40, 41, 191].forEach((count) => {
      const points = chainPoints(count);
      expect(points).toHaveLength(count);
      const places = points.map((point) => point.map((n) => n.toFixed(3)).join());
      expect(new Set(places).size).toBe(count);
    });
    expect(chainPoints(0)).toEqual([]);
  });

  it('keeps a long chain compact enough to fit the stage', () => {
    const long = chainPoints(191);
    expect(span(long.map(([x]) => x))).toBeLessThan(20);
    expect(span(long.map(([, y]) => y))).toBeLessThan(20);
  });

  it('hangs strands around a hoop, the first in front, and cuts a long one', () => {
    const [short, long] = curtainPoints([3, 191]);
    expect(short).toHaveLength(3);
    expect(long).toHaveLength(STRAND_LIMIT);
    expect(short?.[0]?.[2]).toBeCloseTo(curtainRadius(2));
    expect(long?.[0]?.[2]).toBeCloseTo(-curtainRadius(2));
    expect(short?.[1]?.[1]).toBeLessThan(short?.[0]?.[1] ?? 0);
    expect(curtainPoints([])).toEqual([]);
    expect(curtainPoints([2])[0]?.[0]?.[0]).toBe(0);
  });

  it('keeps the strands apart whatever their number', () => {
    [2, 3, 57, 300].forEach((count) => {
      const [first, second] = curtainPoints(Array.from({ length: count }, () => 1));
      const [a, b] = [first?.[0] ?? [0, 0, 0], second?.[0] ?? [0, 0, 0]];
      expect(Math.hypot(a[0] - b[0], a[2] - b[2])).toBeGreaterThan(0.85);
    });
  });

  it('turns the shorter way and reads back the figure in front', () => {
    Array.from({ length: 9 }, (_, index) => index).forEach((index) => {
      expect(frontOf(turnTo(0.4, index, 9), 9)).toBe(index);
      expect(Math.abs(turnTo(0.4, index, 9) - 0.4)).toBeLessThanOrEqual(Math.PI + 1e-9);
    });
    expect(Math.abs(turnTo(7, 0, 1) - 7)).toBeLessThanOrEqual(Math.PI);
    expect(frontOf(1, 0)).toBe(0);
  });
});
