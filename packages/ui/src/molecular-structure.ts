export type MolecularAtom = Readonly<{
  id: number; element: string; x: number; y: number; z: number;
}>;
export type MolecularBond = Readonly<{ id: number; from: number; to: number; order: number }>;

/** Validated V2000 coordinates in angstroms. Camera transformations never mutate this model. */
export default class MolecularStructure {
  private constructor(
    readonly atoms: readonly MolecularAtom[],
    readonly bonds: readonly MolecularBond[],
  ) {}

  static fromSdf(source: string): MolecularStructure {
    const lines = source.replace(/\r/gu, '').split('\n');
    const header = lines[3] ?? '';
    const atomCount = Number(header.slice(0, 3));
    const bondCount = Number(header.slice(3, 6));
    if (!header.includes('V2000') || !Number.isInteger(atomCount) || atomCount < 1
      || atomCount > 2000 || !Number.isInteger(bondCount) || bondCount < 0
      || bondCount > 4000 || lines.length < 4 + atomCount + bondCount) {
      throw new Error('Estrutura SDF ausente, incompleta ou incompatível.');
    }
    const atoms = lines.slice(4, 4 + atomCount).map((line, index) => {
      const coordinates = [line.slice(0, 10), line.slice(10, 20), line.slice(20, 30)];
      if (!coordinates.every((value) => /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/u.test(value.trim())
        && Math.abs(Number(value)) <= 1_000_000)) {
        throw new Error('As coordenadas da estrutura são inválidas.');
      }
      const atom = {
        id: index + 1,
        x: Number(line.slice(0, 10)),
        y: Number(line.slice(10, 20)),
        z: Number(line.slice(20, 30)),
        element: line.slice(31, 34).trim(),
      };
      if (![atom.x, atom.y, atom.z].every(Number.isFinite) || !/^[A-Z][a-z]?$/u.test(atom.element)) {
        throw new Error('As coordenadas da estrutura são inválidas.');
      }
      return Object.freeze(atom);
    });
    const bonds = lines.slice(4 + atomCount, 4 + atomCount + bondCount).map((line, index) => {
      const bond = {
        id: index + 1,
        from: Number(line.slice(0, 3)),
        to: Number(line.slice(3, 6)),
        order: Number(line.slice(6, 9)),
      };
      if (![bond.from, bond.to, bond.order].every(Number.isInteger)
        || bond.from < 1 || bond.to < 1 || bond.from > atomCount || bond.to > atomCount
        || bond.from === bond.to || bond.order < 1 || bond.order > 4) {
        throw new Error('Uma ligação da estrutura é inválida.');
      }
      return Object.freeze(bond);
    });
    return new MolecularStructure(Object.freeze(atoms), Object.freeze(bonds));
  }

  distance(first: number, second: number): number | null {
    const a = this.atoms.find((atom) => atom.id === first);
    const b = this.atoms.find((atom) => atom.id === second);
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) : null;
  }
}
