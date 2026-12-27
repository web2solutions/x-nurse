import type { PlateShape, Vessel } from './plate-layout';

/** The muscle groups a body can light. */
export const muscles = ['chest', 'back', 'shoulders', 'arms', 'core', 'glutes', 'legs'] as const;
export type Muscle = (typeof muscles)[number];

/** Whose body it is: the model of a man or of a woman (005/FR-036). */
export type Sex = 'men' | 'women';

/** How a collateral shows on the outside of the body (023/FR-023). */
export type Look = 'hairline' | 'crown' | 'spots' | 'hair' | 'skin';

/** The systems of the body a visitor can put in focus (005/FR-036). */
export const bodySystems = [
  'muscular', 'skeletal', 'cardiovascular', 'respiratory', 'digestive', 'urinary', 'nervous',
  'endocrine', 'reproductive',
] as const;
export type BodySystem = (typeof bodySystems)[number];

type Spot = { x: number; y: number; z: number };

/**
 * A place of the drawn body, as it is stored: a point on the skin of each sex that has the organ,
 * measured in front of it (023/FR-019). `system` shows that organ; a place of the skin has none.
 */
export type BodyPlace = {
  slug: string; name: string; system: BodySystem | null;
  men: Spot | null; women: Spot | null;
};

/** The colors of the macronutrients, in every drawing and every legend. */
export const macroColors = {
  protein: '#ff7a66', carbohydrate: '#ffcf5c', fat: '#5cc8ff',
} as const;

export type PlateLabels = Readonly<Record<
keyof typeof macroColors, readonly [name: string, amount: string]
>>;

/** The nine public domains that have a figure (005/FR-028, decision 0026). */
export const figureKinds = [
  'peptide', 'steroid', 'SARM', 'supplement', 'supply', 'stack', 'food', 'exercise', 'program',
] as const;
export type FigureKind = (typeof figureKinds)[number];

/** The forms a peptide is published in (005/FR-029). */
export type PackForm = 'vial' | 'liquid' | 'pen' | 'capsules' | 'cream' | 'spray';

/** An object that shows one published item by its own numbers. Every share goes from 0 to 1. */
export type Prop =
  /** A vial filled to a share; `high` is the other end of a published range. */
  | { kind: 'ampoule'; color: string; low: number; high: number }
  /** A ring of 24 hours. Each bar is what remains at that hour; `hour` is where the hand is. */
  | { kind: 'dial'; color: string; low: number[]; high: number[]; hour: number | null }
  /** A closed jar that holds one capsule for each item, up to what it can show. */
  | { kind: 'jar'; color: string; pills: number }
  /** A tower of blocks, the first at the bottom. `height` is its share of the tallest tower. */
  | { kind: 'tower'; color: string; floors: { color: string; on: boolean }[]; height: number }
  /** The form an item comes in, with what its label says, and its chain, one color per residue. */
  | {
    kind: 'pack'; color: string; form: PackForm;
    label: readonly [name: string, amount: string, note: string]; beads: readonly string[];
  }
  /** A plate with one column for each macronutrient, and the food itself in front of them. */
  | {
    kind: 'plate'; color: string; protein: number; carbohydrate: number; fat: number;
    food?: PlateShape | Vessel;
    /** What is written over each column: its name and its amount. */
    labels?: PlateLabels;
  }
  /** A loaded bar: one plate for each set, from the middle outwards. */
  | { kind: 'bar'; color: string; plates: string[] }
  /** A body with one muscle group lit; `also` glows softer (016/FR-003). */
  | { kind: 'body'; color: string; lit: Muscle | null; also?: readonly Muscle[] }
  /** A body with a signal for each class group; `lit` is the position of the chosen one. */
  | {
    kind: 'signals'; color: string; places: readonly (BodyPlace | null)[]; lit: number | null;
    /** The only points to draw; absent for all of them. */
    shown?: readonly number[] | null;
    /** Whose body it is; absent for the one that has the lit place. */
    sex?: Sex;
    /** Larger marks, so each place stays readable on the whole effects body. */
    wide?: boolean;
  }
  /** A peptide on a piece: its chain, its name, and a published note when the stage has one. */
  | {
    kind: 'piece'; color: string; name: string; note: string;
    beads: readonly string[]; front: boolean;
  }
  /**
   * A peptide as its published structure. `source` is the address of that structure; empty when
   * the catalog has none, and the chain stands in its place. Neither stands on a pedestal.
   */
  | {
    kind: 'molecule'; color: string; name: string; note: string; source: string;
    beads: readonly string[]; front: boolean;
  }
  /** The published evidence grade, as a physical seal. */
  | { kind: 'seal'; color: string; grade: string };
export type Figure = { kind: FigureKind; color: string } | Prop;

/** A published span of a timeline, in the unit the catalog wrote. */
export type TimelineUnit = 'minuto' | 'hora' | 'dia' | 'semana' | 'mes';

export type TimelineSpan = { from: number; to: number; unit: TimelineUnit };

/** One published row of a timeline. A span with no number stays a mark. */
export type TimelineStation = {
  label: string;
  text: string;
  span?: TimelineSpan | null;
};

const unitRank: Record<TimelineUnit, number> = {
  minuto: 0, hora: 1, dia: 2, semana: 3, mes: 4,
};

const unitScale: Record<TimelineUnit, number> = {
  minuto: 1, hora: 60, dia: 60 * 24, semana: 60 * 24 * 7, mes: 60 * 24 * 30,
};

const inUnit = (span: TimelineSpan, unit: TimelineUnit): TimelineSpan => {
  const scale = unitScale[span.unit] / unitScale[unit];
  return { from: span.from * scale, to: span.to * scale, unit };
};

/** One row of the Gantt: a bar when the span has numbers, otherwise a mark. */
export type GanttRow = {
  from: number;
  to: number;
  mark: boolean;
};

/** The axis and the rows of a Gantt, from the published spans only. */
export function ganttOf(stations: readonly TimelineStation[]): {
  unit: TimelineUnit | null;
  start: number;
  end: number;
  rows: GanttRow[];
} {
  const units = stations.flatMap((station) => (station.span ? [station.span.unit] : []));
  const unit = units.sort((left, right) => unitRank[right] - unitRank[left])[0] ?? null;
  const numbered = stations.map((station) => (
    station.span && unit ? inUnit(station.span, unit) : null
  ));
  const bounds = numbered.flatMap((span) => (span ? [span.from, span.to] : []));
  const start = bounds.length ? Math.min(0, ...bounds) : 0;
  const end = bounds.length ? Math.max(...bounds) : 0;
  const rows = numbered.map((span, index) => {
    if (span) return { from: span.from, to: span.to, mark: span.from === span.to };
    const before = numbered.slice(0, index).reverse().find((one) => one);
    const after = numbered.slice(index + 1).find((one) => one);
    let at = start;
    if (before && after) at = (before.to + after.from) / 2;
    else if (before) at = end;
    return { from: at, to: at, mark: true };
  });
  return {
    unit, start, end: end === start ? start + 1 : end, rows,
  };
}

/** What a stage draws. Every value comes from published data; the scene invents none. */
export type SceneSpec =
  /** One chain, one color per residue. A pick answers with the residue position. */
  | { kind: 'chain'; colors: string[] }
  /** Many chains hung around a hoop. A pick answers with the chain position. */
  | { kind: 'curtain'; strands: string[][] }
  /** Figures on a turntable. A pick answers with the figure position. */
  | { kind: 'domains'; figures: Figure[] }
  /** Figures in rows: a shelf of jars or of vials. */
  | { kind: 'wall'; figures: Prop[] }
  /** A body that lights the chosen group. A pick answers with the position in `muscles`. */
  | { kind: 'body'; color: string; muscles: Muscle[]; also?: readonly Muscle[] }
  /**
   * A body with one signal for each place. A pick answers with the position in `places`; an entry
   * without a place is chosen only from outside the scene. `alone` shows one item from afar.
   */
  | { kind: 'signals'; color: string; places: readonly (BodyPlace | null)[]; alone?: boolean }
  /**
   * A body and one station for each published effect. A pick answers with the station.
   * `places[i]` is the atlas place of that effect, or null when the words name none.
   */
  | {
    kind: 'effects'; color: string;
    places: readonly (BodyPlace | null)[]; labels: readonly string[];
  }
  /** A Gantt of the published spans. A pick answers with the row. */
  | {
    kind: 'timeline'; color: string;
    stations: readonly TimelineStation[];
  }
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
  if (kind === 'piece' || kind === 'molecule') return { width: 2.2, height: 2.45 };
  if (kind === 'seal' || kind === 'dial') return { width: 2.8, height: 2.2 };
  return ['ampoule', 'tower'].includes(kind)
    ? { width: 1.45, height: 2.75 } : { width: 2, height: 2.6 };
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

/** A coil that stands beside a pack: the beads from the floor up, and their size (005/FR-029). */
export function packCoil(count: number): { places: Point[]; size: number } {
  const [radius, tall] = [0.34, 1.86];
  const turns = Math.min(Math.max(count / 9, 0.6), 9);
  const length = Math.hypot(turns * Math.PI * 2 * radius, tall);
  const size = Math.min(0.13, (length / Math.max(count, 1)) * 0.46);
  return {
    size,
    places: Array.from({ length: count }, (_, index) => {
      const share = count > 1 ? index / (count - 1) : 0.5;
      const angle = share * turns * Math.PI * 2;
      return [Math.cos(angle) * radius, -0.8 + share * tall, Math.sin(angle) * radius] as const;
    }),
  };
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

/** What a visitor reads for each system. */
export const systemLabels: Record<BodySystem, string> = {
  muscular: 'Muscular',
  skeletal: 'Esquelético',
  cardiovascular: 'Cardiovascular',
  respiratory: 'Respiratório',
  digestive: 'Digestivo',
  urinary: 'Urinário',
  nervous: 'Nervoso',
  endocrine: 'Endócrino',
  reproductive: 'Reprodutor',
};

/** The part of the body each system fills: the height of its middle, and half of its height. */
export const systemViews: Partial<Record<BodySystem, readonly [middle: number, half: number]>> = {
  respiratory: [0.8, 0.72],
  digestive: [0.55, 0.92],
  urinary: [0.2, 0.68],
  nervous: [1.05, 0.72],
  endocrine: [0.72, 1.02],
  reproductive: [0, 0.5],
};

/** The same for the model of a woman, who is shorter and has the breasts in this system. */
export const womanViews: typeof systemViews = {
  respiratory: [0.6, 0.66],
  digestive: [0.38, 0.84],
  urinary: [0.05, 0.6],
  nervous: [0.82, 0.68],
  endocrine: [0.6, 0.92],
  reproductive: [0.3, 0.62],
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
