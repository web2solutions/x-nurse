import { describe, expect, it } from 'bun:test';
import type { Body } from './bodies.ts';
import { hairsOf, type Growth } from './hairs.ts';

/** Two flat triangles side by side, one on each side of the middle, that look to the front. */
const points = [-1, 0, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0];
const body = {
  smooth: { points },
  open: points,
  mesh: { points: Float32Array.from(points), faces: Uint32Array.from([0, 1, 2, 1, 3, 2]) },
} as unknown as Body;
const growth: Growth = {
  count: 40, long: 0.01, wide: 0.001, way: () => [0, -1, 0.2], dense: (x) => (x > 0 ? 1 : 0),
};

describe('the hair that grows on the skin (023/FR-023)', () => {
  it('is the same on every build', () => {
    expect(hairsOf(body, growth)).toEqual(hairsOf(body, growth));
  });

  it('draws one bent blade for each hair, off the skin, and only where hair grows', () => {
    const { points: placed, faces } = hairsOf(body, growth);
    expect(placed.length).toBe(growth.count * 5 * 3);
    expect(faces.length).toBe(growth.count * 9);
    for (let hair = 0; hair < growth.count; hair += 1) {
      const root = hair * 15;
      expect(placed[root]!).toBeGreaterThan(-growth.wide);
      expect(placed[root + 14]!).toBeGreaterThan(0);
    }
  });

  it('draws nothing where no place grows hair', () => {
    expect(hairsOf(body, { ...growth, count: 0, dense: () => 0 }).faces.length).toBe(0);
  });
});
