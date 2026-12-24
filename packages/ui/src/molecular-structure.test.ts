import { describe, expect, it } from 'bun:test';
import MolecularStructure, { structureDraws } from './molecular-structure';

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

const coord = (value: number) => value.toFixed(3).padStart(8, ' ');

function pdbAtom(
  serial: number,
  name: string,
  residue: string,
  chain: string,
  sequence: number,
  x: number,
  y: number,
  z: number,
  element: string,
): string {
  const field = name.length === 4 ? name : ` ${name}`.padEnd(4, ' ');
  const serialField = String(serial).padStart(5, ' ');
  const residueField = residue.padEnd(3, ' ');
  const sequenceField = String(sequence).padStart(4, ' ');
  const elementField = element.padStart(2, ' ');
  return `ATOM  ${serialField} ${field} ${residueField} ${chain}${sequenceField}    ${coord(x)}${coord(y)}${coord(z)}  1.00  0.00          ${elementField}`;
}

const peptide = [
  pdbAtom(1, 'N', 'GLY', 'A', 1, 0, 0, 0, 'N'),
  pdbAtom(2, 'CA', 'GLY', 'A', 1, 1.5, 0, 0, 'C'),
  pdbAtom(3, 'C', 'GLY', 'A', 1, 2.5, 1, 0, 'C'),
  pdbAtom(4, 'O', 'GLY', 'A', 1, 2.5, 2, 0, 'O'),
  pdbAtom(5, 'N', 'ALA', 'A', 2, 3.5, 1, 0, 'N'),
  pdbAtom(6, 'CA', 'ALA', 'A', 2, 4.5, 0, 0, 'C'),
  pdbAtom(7, 'C', 'ALA', 'A', 2, 5.5, 0, 0, 'C'),
  pdbAtom(8, 'O', 'ALA', 'A', 2, 5.5, 1, 0, 'O'),
  pdbAtom(9, 'CB', 'ALA', 'A', 2, 4.5, -1.5, 0, 'C'),
  pdbAtom(10, 'N', 'C15', 'A', 3, 6, 0, 0, 'N'),
  pdbAtom(11, 'CA', 'C15', 'A', 3, 7, 0, 0, 'C'),
  pdbAtom(12, 'C', 'C15', 'A', 3, 8, 0, 0, 'C'),
  pdbAtom(13, 'O', 'C15', 'A', 3, 8, 1, 0, 'O'),
  pdbAtom(14, 'SG', 'CYS', 'B', 1, 0, 0, 0, 'S'),
  pdbAtom(15, 'SG', 'CYS', 'B', 3, 2, 0, 0, 'S'),
].join('\n');

describe('published PDB coordinates', () => {
  it('bonds a peptide, a standard side chain, an unknown backbone and a disulfide', () => {
    const model = MolecularStructure.read(peptide);
    expect(model.atoms).toHaveLength(15);
    expect(model.atoms[0]).toEqual({
      id: 1, element: 'N', x: 0, y: 0, z: 0,
    });
    const orders = new Map(model.bonds.map((bond) => [`${bond.from}-${bond.to}`, bond.order]));
    expect(orders.get('3-4')).toBe(2);
    expect(orders.get('3-5')).toBe(1);
    expect(orders.get('6-9')).toBe(1);
    expect(orders.get('7-10')).toBe(1);
    expect(orders.get('10-11')).toBe(1);
    expect(orders.get('14-15')).toBe(1);
    expect(orders.has('14-15') && !orders.has('15-14')).toBe(true);
    expect(model.distance(14, 15)).toBe(2);
  });

  it('reads a real PDB atom line and does not call a header without atoms an SDF', () => {
    const line = 'ATOM      1  N   PRO A   2      29.114  58.211  59.211  1.00 21.97           N  ';
    const model = MolecularStructure.fromPdb(`${line}\nEND`);
    expect(model.atoms).toEqual([{
      id: 1, element: 'N', x: 29.114, y: 58.211, z: 59.211,
    }]);
    expect(() => MolecularStructure.read('END\n')).toThrow('O registro PDB não tem átomos legíveis.');
    expect(() => MolecularStructure.read('')).toThrow('Estrutura SDF ausente, incompleta ou incompatível.');
    expect(MolecularStructure.read(sdf).atoms).toHaveLength(3);
  });

  it('drops unreadable PDB lines and keeps a two-letter element', () => {
    const kept = pdbAtom(1, 'CA', 'GLY', 'A', 1, 1, 2, 3, 'C');
    const short = 'ATOM  short';
    const alternate = `${kept.slice(0, 16)}B${kept.slice(17)}`;
    const unnamed = pdbAtom(2, '', 'GLY', 'A', 1, 1, 2, 3, 'C');
    const badElement = pdbAtom(3, 'CA', 'GLY', 'A', 1, 1, 2, 3, '??');
    const iron = pdbAtom(4, 'FE', 'HEM', 'A', 1, 1, 2, 3, 'FE');
    const het = `HETATM${kept.slice(6)}`;
    expect(() => MolecularStructure.fromPdb([short, alternate, unnamed, badElement].join('\n')))
      .toThrow('O registro PDB não tem átomos legíveis.');
    const model = MolecularStructure.fromPdb([iron, het, 'END'].join('\n'));
    expect(model.atoms.map((atom) => atom.element)).toEqual(['Fe', 'C']);
    expect(MolecularStructure.read(`${kept}\nHETATM\nEND`).atoms).toHaveLength(1);
  });

  it('opens a canvas only when the model has more than one bond', () => {
    const line = 'ATOM      1  N   PRO A   2      29.114  58.211  59.211  1.00 21.97           N  ';
    expect(structureDraws(sdf)).toBe(true);
    expect(structureDraws(`${line}\nEND`)).toBe(false);
    expect(structureDraws('')).toBe(false);
    expect(structureDraws('not a model')).toBe(false);
  });
});
