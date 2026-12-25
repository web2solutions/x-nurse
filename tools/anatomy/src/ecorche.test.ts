import { describe, expect, it } from 'bun:test';
import { ecorchePlace, opened, tendonsOf } from './ecorche.ts';
import { normalsOf, type Mesh } from './mesh.ts';

const triangle = (...points: number[]): Mesh => ({
  points: Float32Array.from(points), faces: Uint32Array.from([0, 1, 2]),
});

describe('the figure of muscles (decision 0043)', () => {
  it('puts each tissue in its place, and leaves out what the figure does not draw', () => {
    expect(ecorchePlace({ name: 'Sternocleidomastoid muscle', matter: 'muscle' }))
      .toEqual({ label: 'Esternocleidomastóideo', tone: 'muscle', group: 'other' });
    expect(ecorchePlace({ name: 'Eyeball', matter: 'eye' })?.tone).toBe('eye');
    expect(ecorchePlace({ name: 'Iris', matter: 'iris' })?.tone).toBe('iris');
    expect(ecorchePlace({ name: 'Femur', matter: 'bone' })?.label).toBe('Ossos');
    expect(ecorchePlace({ name: 'Molar', matter: 'tooth' })?.label).toBe('Dentes');
    expect(ecorchePlace({ name: 'Meniscus', matter: 'cartilage' })?.label).toBe('Cartilagens');
    expect(ecorchePlace({ name: 'Ligament', matter: 'tendon' })?.tone).toBe('tendon');
    expect(ecorchePlace({ name: 'Something', matter: 'fat' })).toBeNull();
  });

  it('opens the front of the belly and keeps the side', () => {
    expect(opened(triangle(0, 0.4, 0.1, 0.01, 0.4, 0.1, 0, 0.41, 0.1)).faces).toHaveLength(0);
    expect(opened(triangle(0.4, 0.4, 0.1, 0.41, 0.4, 0.1, 0.4, 0.41, 0.1)).faces).toHaveLength(3);
    expect(opened(triangle(0, 0.4, -0.1, 0.01, 0.4, -0.1, 0, 0.41, -0.1)).faces).toHaveLength(3);
  });

  it('gives a share from 0 to 1 of tendon to each corner', () => {
    const box: Mesh = {
      points: Float32Array.from([[0, 0], [0.1, 0], [0.1, -0.1], [0, -0.1]]
        .flatMap(([x, z]) => [x!, 0, z!, x!, 0.4, z!])),
      faces: Uint32Array.from([
        0, 2, 1, 2, 3, 1, 2, 4, 3, 4, 5, 3, 4, 6, 5, 6, 7, 5, 6, 0, 7, 0, 1, 7,
        0, 4, 2, 0, 6, 4, 1, 3, 5, 1, 5, 7]),
    };
    const shares = tendonsOf(box, normalsOf(box));
    expect(shares).toHaveLength(8);
    shares.forEach((share) => {
      expect(share).toBeGreaterThanOrEqual(0);
      expect(share).toBeLessThanOrEqual(1);
    });
  });
});
