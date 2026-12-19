/** The muscle groups a body can light. */
export const muscles = ['chest', 'back', 'shoulders', 'arms', 'core', 'glutes', 'legs'] as const;
export type Muscle = (typeof muscles)[number];

/** The colors of the macronutrients, in every drawing and every legend. */
export const macroColors = {
  protein: '#ff7a66', carbohydrate: '#ffcf5c', fat: '#5cc8ff',
} as const;

/** The nine public domains that have a figure (005/FR-028, decision 0026). */
export const figureKinds = [
  'peptide', 'steroid', 'SARM', 'supplement', 'supply', 'stack', 'food', 'exercise', 'program',
] as const;
export type FigureKind = (typeof figureKinds)[number];

/** An object that shows one published item by its own numbers. Every share goes from 0 to 1. */
export type Prop =
  /** A vial filled to a share; `high` is the other end of a published range. */
  | { kind: 'ampoule'; color: string; low: number; high: number }
  /** A ring of 24 hours. Each bar is what remains at that hour; `hour` is where the hand is. */
  | { kind: 'dial'; color: string; low: number[]; high: number[]; hour: number | null }
  /** A closed jar that holds one capsule for each item, up to what it can show. */
  | { kind: 'jar'; color: string; pills: number }
  /** A labelled drawer. It opens when it is chosen. */
  | { kind: 'drawer'; color: string; label: string }
  /** A tower of blocks, the first at the bottom. `height` is its share of the tallest tower. */
  | { kind: 'tower'; color: string; floors: { color: string; on: boolean }[]; height: number }
  /** A plate with one column for each macronutrient. */
  | { kind: 'plate'; color: string; protein: number; carbohydrate: number; fat: number }
  /** A loaded bar: one plate for each set, from the middle outwards. */
  | { kind: 'bar'; color: string; plates: string[] }
  /** A body with one muscle group lit. */
  /** A body with one muscle group lit; `also` glows softer (016/FR-003). */
  | { kind: 'body'; color: string; lit: Muscle | null; also?: readonly Muscle[] };
export type Figure = { kind: FigureKind; color: string } | Prop;

/** What a stage draws. Every value comes from published data; the scene invents none. */
export type SceneSpec =
  /** One chain, one color per residue. A pick answers with the residue position. */
  | { kind: 'chain'; colors: string[] }
  /** Many chains hung around a hoop. A pick answers with the chain position. */
  | { kind: 'curtain'; strands: string[][] }
  /** Figures on a turntable. A pick answers with the figure position. */
  | { kind: 'domains'; figures: Figure[] }
  /** Figures in rows: a cabinet of drawers or a shelf of jars. */
  | { kind: 'wall'; figures: Prop[] }
  /** A body that lights the chosen group. A pick answers with the position in `muscles`. */
  | { kind: 'body'; color: string; muscles: Muscle[]; also?: readonly Muscle[] }
  /** Capsules that fall into an open jar, one for each item. `size` is 1 for a plain capsule. */
  | { kind: 'pour'; pills: { color: string; size: number }[] };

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

/** The size of one place on a wall. */
export const wallCell = (kind: Prop['kind']): { width: number; height: number } => {
  if (kind === 'drawer') return { width: 2.3, height: 0.8 };
  return ['ampoule', 'tower'].includes(kind) ? { width: 1.45, height: 2.75 } : { width: 2, height: 2.6 };
};

/** How many columns a wall has, so that it fills a stage of this shape best. */
export function wallColumns(count: number, aspect: number, kind: Prop['kind']): number {
  const { width, height } = wallCell(kind);
  let best = 1;
  let least = Infinity;
  for (let columns = 1; columns <= Math.max(count, 1); columns += 1) {
    const rows = Math.ceil(count / columns);
    // The camera distance this grid needs: the smaller, the bigger every place is drawn.
    const far = Math.max((columns * width) / aspect, rows * height);
    if (far < least) [best, least] = [columns, far];
  }
  return best;
}

/** The center of each place of a wall, row by row from the top left. */
export function wallPlaces(count: number, columns: number, kind: Prop['kind']): Point[] {
  const { width, height } = wallCell(kind);
  const rows = Math.ceil(count / columns);
  return Array.from({ length: count }, (_, index) => [
    ((index % columns) - (columns - 1) / 2) * width,
    ((rows - 1) / 2 - Math.floor(index / columns)) * height,
    0,
  ] as const);
}

const PER_LAYER = 9;

/** Where each capsule rests in the open jar, in layers, the first at the bottom. */
export function pourPlaces(count: number): Point[] {
  return Array.from({ length: count }, (_, index) => {
    const spot = index % PER_LAYER;
    const angle = index * 2.39996;
    const reach = Math.sqrt((spot + 0.35) / PER_LAYER) * 1.15;
    return [
      Math.cos(angle) * reach, Math.floor(index / PER_LAYER) * 0.44, Math.sin(angle) * reach,
    ] as const;
  });
}

/** The height of a falling thing that bounces, from 1 (let go) to 0 (at rest). */
export function dropHeight(progress: number): number {
  if (progress <= 0) return 1;
  if (progress >= 1) return 0;
  if (progress < 0.6) return 1 - (progress / 0.6) ** 2;
  const bounce = (progress - 0.6) / 0.4;
  return 0.16 * 4 * bounce * (1 - bounce);
}

/** A rounded shape of the drawn body: its center, its half sizes, and its lean. */
export type BodyShape = { at: Point; size: Point; lean: number };

const shape = (at: Point, size: Point, lean = 0): BodyShape => ({ at, size, lean });
/** The same shape on both sides of the body. */
const pair = (at: Point, size: Point, lean = 0): BodyShape[] => [
  shape(at, size, lean), shape([-at[0], at[1], at[2]], size, -lean),
];

/** The body under the muscles. One unit is about half a meter; the front looks to +z. */
export const bodyShapes: BodyShape[] = [
  shape([0, 1.42, 0.01], [0.16, 0.21, 0.18]),
  shape([0, 1.17, 0], [0.085, 0.14, 0.09]),
  shape([0, 0.78, 0], [0.35, 0.42, 0.21]),
  shape([0, 0.34, 0], [0.265, 0.34, 0.17]),
  shape([0, 0.03, 0], [0.3, 0.22, 0.19]),
  ...pair([0.47, 0.7, 0], [0.095, 0.31, 0.1], 0.14),
  ...pair([0.57, 0.18, 0.04], [0.07, 0.29, 0.075], 0.12),
  ...pair([0.62, -0.17, 0.06], [0.055, 0.11, 0.045], 0.1),
  ...pair([0.17, -0.42, 0], [0.145, 0.45, 0.155], 0.03),
  ...pair([0.19, -1.08, 0], [0.095, 0.4, 0.105]),
  ...pair([0.2, -1.5, 0.08], [0.075, 0.055, 0.17]),
];

/** Where each muscle group sits on the body. */
export const muscleShapes: Record<Muscle, BodyShape[]> = {
  chest: pair([0.155, 0.9, 0.15], [0.165, 0.135, 0.085], 0.12),
  back: [
    ...pair([0.17, 0.7, -0.14], [0.16, 0.31, 0.09], -0.2),
    shape([0, 1.01, -0.12], [0.2, 0.14, 0.08]),
  ],
  shoulders: pair([0.415, 0.98, 0], [0.135, 0.14, 0.135], 0.3),
  arms: pair([0.48, 0.68, 0.03], [0.11, 0.215, 0.115], 0.14),
  core: [0.5, 0.35, 0.2].flatMap((y) => pair([0.075, y, 0.15], [0.07, 0.068, 0.045])),
  glutes: pair([0.135, 0, -0.13], [0.145, 0.15, 0.11]),
  legs: [
    ...pair([0.17, -0.4, 0.05], [0.14, 0.36, 0.135], 0.03),
    ...pair([0.19, -0.98, -0.04], [0.095, 0.22, 0.09]),
  ],
};

/** The groups seen from behind. */
export const isBehind = (muscle: Muscle): boolean => muscle === 'back' || muscle === 'glutes';

/** The most plates a bar holds in view. */
export const PLATE_LIMIT = 40;

/**
 * Where plate `index` of `count` sits on a bar: one on each side in turn, from the middle
 * outwards. A full bar packs them closer, so each set keeps its plate.
 */
export const platePlace = (index: number, count: number): number => {
  const gap = Math.min(0.1, 1.15 / Math.max(Math.ceil(count / 2) - 1, 1));
  return (index % 2 === 0 ? -1 : 1) * (0.42 + Math.floor(index / 2) * gap);
};
