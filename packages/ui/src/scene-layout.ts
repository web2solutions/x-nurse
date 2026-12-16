/** The nine public domains that have a figure (005/FR-028, decision 0026). */
export const figureKinds = [
  'peptide', 'steroid', 'SARM', 'supplement', 'supply', 'stack', 'food', 'exercise', 'program',
] as const;
export type FigureKind = (typeof figureKinds)[number];

/** What a stage draws. Every value comes from published data; the scene invents none. */
export type SceneSpec =
  /** One chain, one color per residue. A pick answers with the residue position. */
  | { kind: 'chain'; colors: string[] }
  /** Many chains hung around a hoop. A pick answers with the chain position. */
  | { kind: 'curtain'; strands: string[][] }
  /** One figure per domain on a turntable. A pick answers with the figure position. */
  | { kind: 'domains'; figures: { kind: FigureKind; color: string }[] };

export type Point = readonly [x: number, y: number, z: number];

/** Residues drawn in a straight coil; a longer chain is coiled once more so it stays in view. */
const STRAIGHT_LIMIT = 40;
const RISE = 0.62;
const TURN = (100 * Math.PI) / 180;

/**
 * Bead centers of a drawn chain. It is a drawing of the order of the residues, not the fold of
 * the molecule, and the page says so.
 */
export function chainPoints(count: number): Point[] {
  const coiled = count > STRAIGHT_LIMIT;
  const radius = coiled ? 0.8 : 1.05;
  const major = Math.max(3.4, count / 34);
  return Array.from({ length: count }, (_, index) => {
    const along = (index - (count - 1) / 2) * RISE;
    const spin = index * TURN;
    const outward = Math.cos(spin) * radius;
    const side = Math.sin(spin) * radius;
    if (!coiled) return [along, outward, side];
    const around = along / major;
    const reach = major + outward;
    return [(along / (2 * Math.PI * major)) * 3.3 + side * 0.45,
      Math.cos(around) * reach, Math.sin(around) * reach];
  });
}

/** The longest strand the curtain hangs. A longer chain is cut; its label states the count. */
export const STRAND_LIMIT = 44;
export const STRAND_GAP = 0.92;
const BEAD_DROP = 0.4;

/** The hoop that holds `count` strands at an even distance. */
export const curtainRadius = (count: number): number => (
  count > 1 ? Math.max(1.4, (count * STRAND_GAP) / (2 * Math.PI)) : 0
);

/** Where each bead of a curtain hangs: strands around a hoop, the first one in front. */
export function curtainPoints(lengths: readonly number[]): Point[][] {
  const radius = curtainRadius(lengths.length);
  return lengths.map((length, strand) => {
    const angle = (strand / lengths.length) * Math.PI * 2;
    return Array.from({ length: Math.min(length, STRAND_LIMIT) }, (_, bead) => (
      [Math.sin(angle) * radius, -0.6 - bead * BEAD_DROP, Math.cos(angle) * radius] as const
    ));
  });
}

/** The shortest turn, in radians, from one turntable angle to the place of `index` of `count`. */
export function turnTo(current: number, index: number, count: number): number {
  const full = 2 * Math.PI;
  const wanted = -(index / Math.max(count, 1)) * full;
  const delta = ((((wanted - current) % full) + full * 1.5) % full) - full / 2;
  return current + delta;
}

/** The figure nearest to the visitor for a turntable angle. */
export function frontOf(angle: number, count: number): number {
  if (count < 1) return 0;
  const step = (2 * Math.PI) / count;
  return ((Math.round(-angle / step) % count) + count) % count;
}
