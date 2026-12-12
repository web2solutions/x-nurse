import { describe, expect, it } from 'bun:test';
import MolecularStructure from './molecular-structure';

const sdf = `Example\n calculated\n\n  3  2  0  0  0  0            999 V2000
    0.0000    0.0000    0.0000 O   0  0
    3.0000    4.0000    0.0000 C   0  0
    3.0000    4.0000    2.0000 H   0  0
  1  2  2  0
  2  3  1  0
M  END
$$$$`;

describe('009/FR-013–018: validated molecular coordinates', () => {
  it('preserves source coordinates, bond order and calibrated distance independently of render transforms', () => {
    const model = MolecularStructure.fromSdf(sdf);
    expect(model.atoms).toHaveLength(3);
    expect(model.bonds).toEqual([{
      id: 1, from: 1, to: 2, order: 2,
    }, {
      id: 2, from: 2, to: 3, order: 1,
    }]);
    expect(model.distance(1, 2)).toBe(5);
    expect(model.distance(2, 3)).toBe(2);
    expect(model.distance(1, 1)).toBe(0);
    expect(model.atoms[1]).toEqual({
      id: 2, element: 'C', x: 3, y: 4, z: 0,
    });
    expect(model.distance(1, 99)).toBeNull();
  });

  it.each([
    '', sdf.replace('V2000', 'V3000'), sdf.replace('  3  2', '  0  2'),
    sdf.replace('  3  2', '999999'), sdf.replace('    3.0000', '       NaN'),
    sdf.replace(' O ', ' ? '), sdf.replace('  1  2  2', '  1 99  2'),
    sdf.replace('    0.0000    0.0000    0.0000 O', `${' '.repeat(31)}O`),
    sdf.replace('    0.0000', '      0x10'), sdf.replace('    0.0000', '     1e308'),
    sdf.replace('  1  2  2', '  1  1  2'), sdf.replace('  1  2  2', '  1  2  9'),
    sdf.split('\n').slice(0, 5).join('\n'),
  ])('rejects unsupported, incomplete and malformed sources rather than fabricating a model', (source) => {
    expect(() => MolecularStructure.fromSdf(source)).toThrow();
  });
});
