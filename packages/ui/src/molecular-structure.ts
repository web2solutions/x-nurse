export type MolecularAtom = Readonly<{
  id: number; element: string; x: number; y: number; z: number;
}>;
export type MolecularBond = Readonly<{ id: number; from: number; to: number; order: number }>;

type PdbAtom = MolecularAtom & {
  name: string;
  residue: string;
  chain: string;
  sequence: number;
};

type OpenBond = { from: number; to: number; order: number };

const link = (left: string, right: string, order: number) => [left, right, order] as const;

const ring = (pairs: readonly (readonly [string, string])[]) => pairs.map(
  ([left, right]) => link(left, right, 4),
);

/** Heavy-atom side chains of the twenty residues these published PDBs use. */
const sideChains: Record<string, readonly (readonly [string, string, number])[]> = {
  ALA: [link('CA', 'CB', 1)],
  ARG: [
    link('CA', 'CB', 1), link('CB', 'CG', 1), link('CG', 'CD', 1), link('CD', 'NE', 1),
    link('NE', 'CZ', 1), link('CZ', 'NH1', 1), link('CZ', 'NH2', 1),
  ],
  ASN: [link('CA', 'CB', 1), link('CB', 'CG', 1), link('CG', 'OD1', 2), link('CG', 'ND2', 1)],
  ASP: [link('CA', 'CB', 1), link('CB', 'CG', 1), link('CG', 'OD1', 2), link('CG', 'OD2', 1)],
  CYS: [link('CA', 'CB', 1), link('CB', 'SG', 1)],
  GLN: [
    link('CA', 'CB', 1), link('CB', 'CG', 1), link('CG', 'CD', 1),
    link('CD', 'OE1', 2), link('CD', 'NE2', 1),
  ],
  GLU: [
    link('CA', 'CB', 1), link('CB', 'CG', 1), link('CG', 'CD', 1),
    link('CD', 'OE1', 2), link('CD', 'OE2', 1),
  ],
  HIS: [link('CA', 'CB', 1), link('CB', 'CG', 1), ...ring([
    ['CG', 'ND1'], ['ND1', 'CE1'], ['CE1', 'NE2'], ['NE2', 'CD2'], ['CD2', 'CG'],
  ])],
  ILE: [link('CA', 'CB', 1), link('CB', 'CG1', 1), link('CG1', 'CD1', 1), link('CB', 'CG2', 1)],
  LEU: [link('CA', 'CB', 1), link('CB', 'CG', 1), link('CG', 'CD1', 1), link('CG', 'CD2', 1)],
  LYS: [
    link('CA', 'CB', 1), link('CB', 'CG', 1), link('CG', 'CD', 1),
    link('CD', 'CE', 1), link('CE', 'NZ', 1),
  ],
  MET: [link('CA', 'CB', 1), link('CB', 'CG', 1), link('CG', 'SD', 1), link('SD', 'CE', 1)],
  PHE: [link('CA', 'CB', 1), link('CB', 'CG', 1), ...ring([
    ['CG', 'CD1'], ['CD1', 'CE1'], ['CE1', 'CZ'], ['CZ', 'CE2'], ['CE2', 'CD2'], ['CD2', 'CG'],
  ])],
  PRO: [link('CA', 'CB', 1), link('CB', 'CG', 1), link('CG', 'CD', 1), link('CD', 'N', 1)],
  SER: [link('CA', 'CB', 1), link('CB', 'OG', 1)],
  THR: [link('CA', 'CB', 1), link('CB', 'OG1', 1), link('CB', 'CG2', 1)],
  TRP: [link('CA', 'CB', 1), link('CB', 'CG', 1), ...ring([
    ['CG', 'CD1'], ['CD1', 'NE1'], ['NE1', 'CE2'], ['CE2', 'CD2'], ['CD2', 'CG'],
    ['CD2', 'CE3'], ['CE3', 'CZ3'], ['CZ3', 'CH2'], ['CH2', 'CZ2'], ['CZ2', 'CE2'],
  ])],
  TYR: [link('CA', 'CB', 1), link('CB', 'CG', 1), link('CZ', 'OH', 1), ...ring([
    ['CG', 'CD1'], ['CD1', 'CE1'], ['CE1', 'CZ'], ['CZ', 'CE2'], ['CE2', 'CD2'], ['CD2', 'CG'],
  ])],
  VAL: [link('CA', 'CB', 1), link('CB', 'CG1', 1), link('CB', 'CG2', 1)],
};

const pair = (
  left: PdbAtom | undefined,
  right: PdbAtom | undefined,
  order: number,
): OpenBond[] => (
  !left || !right || left.id === right.id ? [] : [{ from: left.id, to: right.id, order }]
);

function elementOf(line: string): string {
  const published = line.slice(76, 78).trim();
  const raw = published || line.slice(12, 14).trim();
  return raw.length === 2
    ? `${raw.charAt(0).toUpperCase()}${raw.charAt(1).toLowerCase()}`
    : raw.toUpperCase();
}

/** One kept atom, or none when the line is not a selected conformation with coordinates. */
function pdbAtom(line: string): PdbAtom[] {
  if ((!line.startsWith('ATOM') && !line.startsWith('HETATM')) || line.length < 54) {
    return [];
  }
  const alternate = line.charAt(16);
  if (alternate !== ' ' && alternate !== 'A') {
    return [];
  }
  const name = line.slice(12, 16).trim();
  const residue = line.slice(17, 20).trim();
  const sequence = Number(line.slice(22, 26));
  const coordinates = [line.slice(30, 38), line.slice(38, 46), line.slice(46, 54)];
  const numbers = coordinates.map((value) => Number(value));
  const [x, y, z] = numbers;
  const element = elementOf(line);
  const readable = Number.isInteger(sequence) && name !== '' && residue !== ''
      && numbers.every((value) => Number.isFinite(value) && Math.abs(value) <= 1_000_000)
      && /^[A-Z][a-z]?$/u.test(element);
  if (!readable || x === undefined || y === undefined || z === undefined) {
    return [];
  }
  return [{
    id: 0,
    name,
    residue,
    chain: line.charAt(21),
    sequence,
    element,
    x,
    y,
    z,
  }];
}
function residuesOf(atoms: readonly PdbAtom[]): PdbAtom[][] {
  const groups = new Map<string, PdbAtom[]>();
  atoms.forEach((atom) => {
    const key = `${atom.chain}\u0000${atom.sequence}`;
    const current = groups.get(key);
    if (current) {
      current.push(atom);
      return;
    }
    groups.set(key, [atom]);
  });
  return [...groups.values()];
}
function residueBonds(residue: readonly PdbAtom[]): OpenBond[] {
  const byName = new Map<string, PdbAtom>();
  residue.forEach((atom) => {
    if (!byName.has(atom.name)) {
      byName.set(atom.name, atom);
    }
  });
  const pick = (name: string) => byName.get(name);
  const residueName = residue[0]?.residue ?? '';
  const extra = sideChains[residueName] ?? [];
  return [
    ...pair(pick('N'), pick('CA'), 1),
    ...pair(pick('CA'), pick('C'), 1),
    ...pair(pick('C'), pick('O'), 2),
    ...extra.flatMap(([left, right, order]) => pair(pick(left), pick(right), order)),
  ];
}
function peptideBonds(residues: readonly (readonly PdbAtom[])[]): OpenBond[] {
  const chains = new Map<string, PdbAtom[][]>();
  residues.forEach((residue) => {
    const chain = residue[0]?.chain ?? '';
    const current = chains.get(chain);
    if (current) {
      current.push([...residue]);
      return;
    }
    chains.set(chain, [[...residue]]);
  });
  return [...chains.values()].flatMap((chain) => {
    const ordered = [...chain].sort((left, right) => (
      (left[0]?.sequence ?? 0) - (right[0]?.sequence ?? 0)
    ));
    return ordered.flatMap((residue, index) => {
      const next = ordered[index + 1];
      if (!next || (next[0]?.sequence ?? 0) !== (residue[0]?.sequence ?? 0) + 1) {
        return [];
      }
      return pair(
        residue.find((atom) => atom.name === 'C'),
        next.find((atom) => atom.name === 'N'),
        1,
      );
    });
  });
}
function disulfides(atoms: readonly PdbAtom[]): OpenBond[] {
  const sulfurs = atoms.filter((atom) => atom.name === 'SG');
  return sulfurs.flatMap((left, index) => sulfurs.slice(index + 1).flatMap((right) => {
    const span = Math.hypot(left.x - right.x, left.y - right.y, left.z - right.z);
    return span >= 1.8 && span <= 2.4 ? pair(left, right, 1) : [];
  }));
}
function pdbBonds(atoms: readonly PdbAtom[]): OpenBond[] {
  const residues = residuesOf(atoms);
  const named = residues.flatMap((residue) => residueBonds(residue));
  const peptides = peptideBonds(residues);
  const bridges = disulfides(atoms);
  return [...named, ...peptides, ...bridges];
}

/** Validated coordinates in angstroms. Camera transformations never mutate this model. */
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

  /** SDF V2000 stays on its own reader. A Protein Data Bank record is read as ATOM/HETATM. */
  static read(source: string): MolecularStructure {
    const lines = source.replace(/\r/gu, '').split('\n');
    if ((lines[3] ?? '').includes('V2000')) {
      return MolecularStructure.fromSdf(source);
    }
    const pdb = lines.some((line) => /^(?:ATOM|HETATM|HEADER|END|REMARK|CRYST1)/u.test(line));
    if (pdb) {
      return MolecularStructure.fromPdb(source);
    }
    throw new Error('Estrutura SDF ausente, incompleta ou incompatível.');
  }

  /**
   * Heavy atoms of a published PDB. Backbone and the standard side chains are bonded by atom
   * name. A peptide bond joins consecutive residue numbers on the same chain. A disulfide is
   * only an SG–SG pair whose published distance is 1.8–2.4 Å.
   */
  static fromPdb(source: string): MolecularStructure {
    const lines = source.replace(/\r/gu, '').split('\n');
    const parsed = lines.flatMap((line) => pdbAtom(line));
    if (parsed.length < 1) {
      throw new Error('O registro PDB não tem átomos legíveis.');
    }
    if (parsed.length > 2000) {
      throw new Error('O PDB publicado passa de 2000 átomos.');
    }
    const atoms = parsed.map((atom, index) => ({ ...atom, id: index + 1 }));
    const bonds = pdbBonds(atoms).map((bond, index) => Object.freeze({
      id: index + 1, from: bond.from, to: bond.to, order: bond.order,
    }));
    const model = atoms.map((atom) => Object.freeze({
      id: atom.id, element: atom.element, x: atom.x, y: atom.y, z: atom.z,
    }));
    return new MolecularStructure(Object.freeze(model), Object.freeze(bonds));
  }

  distance(first: number, second: number): number | null {
    const a = this.atoms.find((atom) => atom.id === first);
    const b = this.atoms.find((atom) => atom.id === second);
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) : null;
  }
}

/** A canvas is worth opening only when the model has more than one bond. */
export function structureDraws(source: string): boolean {
  const text = source.trim();
  if (!text) return false;
  try {
    return MolecularStructure.read(text).bonds.length > 1;
  } catch {
    return false;
  }
}
