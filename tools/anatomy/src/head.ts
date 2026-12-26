import type { Body } from './bodies.ts';
import { normalsOf, weld, type Mesh } from './mesh.ts';

type Point = [number, number, number];

/**
 * How far a place of the open mesh, in its own decimeters, is inside a part of the skin; under
 * zero it is outside.
 */
const parts: Record<'ear' | 'lip' | 'lid' | 'nose' | 'breast', (x: number, y: number, z: number) => number> = {
  ear: (x, y, z) => Math.min(
    Math.abs(x) - 0.685,
    (1 - Math.hypot((y - 7.1) / 0.29, (z - 0.42) / 0.26)) * 0.25,
  ),
  lip: (x, y, z) => Math.min(z - 1.3, (1 - Math.hypot(
    x / 0.29,
    (y - 6.61) / (y > 6.61 ? 0.15 : 0.13),
  )) * 0.14),
  lid: (x, y, z) => Math.min(z - 1.2, (1 - Math.hypot(
    (Math.abs(x) - 0.335) / 0.21,
    (y - 7.29) / 0.15,
  )) * 0.15),
  nose: (x, y, z) => Math.min(
    z - 1.3,
    y - 6.8,
    7.4 - y,
    0.075 + 0.165 * Math.min(1, Math.max(0, (7.36 - y) / 0.38)) - Math.abs(x),
  ),
  breast: (x, y, z) => Math.min(z - 0.75, (1 - Math.hypot(
    (Math.abs(x) - 0.76) / 0.66,
    (y - 4.02) / (y > 4.02 ? 0.78 : 0.62),
  )) * 0.6),
};
/** How far the border of a part goes under what is around it, and how wide that border is. */
const face = { deep: 0.007, wide: 0.05 };
const chest = { deep: 0.05, wide: 0.16 };

/** One part of the skin of a body, cut along an even line that goes under the muscles. */
export function skinPart({ smooth, open, mesh }: Body, part: keyof typeof parts): Mesh {
  const inside = Float32Array.from({ length: open.length / 3 }, (_, at) => (
    parts[part](open[at * 3]!, open[at * 3 + 1]!, open[at * 3 + 2]!)));
  const ways = normalsOf(mesh);
  // The skull is a little narrower than the skin: the ear comes in to it.
  const near = part === 'ear' ? 0.011 : 0;
  const { deep: most, wide } = part === 'breast' ? chest : face;
  const placed = (at: number): number[] => {
    const share = Math.min(1, Math.max(0, inside[at]!) / wide);
    const deep = most * (1 - share) ** (part === 'breast' ? 2 : 1);
    return [0, 1, 2].map((axis) => {
      const value = smooth.points[at * 3 + axis]!;
      return value - ways[at * 3 + axis]! * deep - (axis ? 0 : Math.sign(value) * near);
    });
  };
  const corners: number[] = [];
  for (let at = 0; at < mesh.faces.length; at += 3) {
    const own = [0, 1, 2].map((corner) => mesh.faces[at + corner]!);
    // The triangle keeps what is inside, with a new corner where a side crosses the line.
    const kept = own.flatMap((from, corner) => {
      const to = own[(corner + 1) % 3]!;
      const [a, b] = [inside[from]!, inside[to]!];
      const list = a >= 0 ? [placed(from)] : [];
      if ((a >= 0) !== (b >= 0)) {
        const [start, end] = [placed(from), placed(to)];
        list.push(start.map((value, axis) => value + (end[axis]! - value) * (a / (a - b))));
      }
      return list;
    });
    for (let corner = 1; corner < kept.length - 1; corner += 1) {
      corners.push(...kept[0]!, ...kept[corner]!, ...kept[corner + 1]!);
    }
  }
  return weld(corners, Array.from({ length: corners.length / 3 }, (_, at) => at));
}

const ease = (low: number, high: number, value: number): number => {
  const share = Math.max(0, Math.min(1, (value - low) / (high - low)));
  return share * share * (3 - 2 * share);
};

/**
 * The same places of the head on both models: on the muscles and bones of Z-Anatomy in the scene,
 * and on the open mesh of the skin. The last number is the tissue between the two.
 */
const marks: readonly (readonly [own: Point, skin: Point, deep: number])[] = [
  [[0, 1.305, 0.232], [0, 6.925, 1.678], 0.006], [[0, 1.267, 0.193], [0, 6.629, 1.576], 0.013],
  [[0, 1.205, 0.174], [0, 6.359, 1.496], 0.012], [[0, 1.39, 0.17], [0, 7.336, 1.506], 0.01],
  [[0, 1.43, 0.18], [0, 7.56, 1.531], 0.01], [[0, 1.52, 0.15], [0, 8.069, 1.356], 0.011],
  [[0, 1.58, -0.04], [0, 8.48, 0.504], 0.011], [[0, 1.43, -0.172], [0, 7.537, -0.39], 0.014],
  [[0.045, 1.265, 0.168], [0.245, 6.618, 1.439], 0.008],
  [[0.141, 1.46, -0.02], [0.749, 7.654, 0.476], 0.008],
  [[0.12, 1.317, 0.012], [0.701, 7.095, 0.55], 0.012],
  [[0.095, 1.235, 0.035], [0.55, 6.6, 0.62], 0.014],
  [[0.1, 1.335, 0.12], [0.536, 7.004, 1.282], 0.01],
];
/** The middle of an eye of Z-Anatomy. */
const EYE: Point = [0.056, 1.3655, 0.136];
/** Places of the neck and the shoulders, which do not move. */
const still: readonly Point[] = [[0, 1.1, 0.06], [0.09, 1.1, -0.02], [0, 1.12, -0.11],
  [0.3, 1.05, -0.05], [0, 0.9, 0.1], [0, 0.9, -0.15]];

/** Solves a square set of equations with one column of answers for each axis. */
function solved(given: readonly (readonly number[])[]): number[][] {
  let rows = given.map((row) => [...row]);
  const count = rows.length;
  for (let at = 0; at < count; at += 1) {
    let best = at;
    for (let row = at + 1; row < count; row += 1) {
      if (Math.abs(rows[row]![at]!) > Math.abs(rows[best]![at]!)) best = row;
    }
    [rows[at], rows[best]] = [rows[best]!, rows[at]!];
    const own = rows[at]!;
    rows = rows.map((row, index) => (index === at ? row
      : row.map((value, column) => value - own[column]! * (row[at]! / own[at]!))));
  }
  return rows.map((row, at) => row.slice(count).map((value) => value / row[at]!));
}

/** The middle of the left or the right eye: a helper cube of the open mesh moves with the head. */
const seatOf = ({ source, points }: Body, side: 'l' | 'r'): Point => {
  const goal = source.joints.get(`${side}-eye`)!;
  const near = source.points
    .map((at, index) => ({
      index, far: Math.hypot(...at.map((value, axis) => value - goal[axis]!)),
    }))
    .sort((a, b) => a.far - b.far).slice(0, 8);
  return [0, 1, 2].map((axis) => near.reduce((sum, { index }) => (
    sum + points[index * 3 + axis]! / 8), 0)) as Point;
};

/**
 * Moves the muscles and bones of the head under the face of a body, by the places that both
 * models share; between them everything bends evenly. The neck keeps its place.
 */
export function underFace(body: Body): (mesh: Mesh) => Mesh {
  const used = [...new Set(body.smooth.corners.flatMap((sides) => sides.map(([place]) => place)))];
  const middle: Point = [0, 1.4, -0.02];
  const skinAt = (goal: Point, deep: number): Point => {
    const [best] = used.reduce(([place, least], at) => {
      const far = Math.hypot(...goal.map((value, axis) => body.open[at * 3 + axis]! - value));
      return far < least ? [at, far] : [place, least];
    }, [0, Infinity]);
    const own = body.smooth.points.slice(best! * 3, best! * 3 + 3);
    const long = Math.hypot(...own.map((value, axis) => value - middle[axis]!));
    return own.map((value, axis) => value - ((value - middle[axis]!) / long) * deep) as Point;
  };
  const half: [Point, Point][] = [
    ...marks.map(([own, skin, deep]): [Point, Point] => [own, skinAt(skin, deep)]),
    [EYE, seatOf(body, 'l')],
    ...still.map((at): [Point, Point] => [at, at]),
  ];
  const pairs = half.flatMap(([own, goal]): [Point, Point][] => (own[0] === 0 ? [[own, goal]]
    : [[own, goal], [[-own[0], own[1], own[2]], [-goal[0], goal[1], goal[2]]]]));
  const count = pairs.length;
  const bend = solved([
    ...pairs.map(([own, goal]) => [
      ...pairs.map(([other]) => Math.hypot(...own.map((value, axis) => value - other[axis]!))),
      1, ...own, ...goal.map((value, axis) => value - own[axis]!)]),
    ...[0, 1, 2, 3].map((line) => [
      ...pairs.map(([own]) => (line ? own[line - 1]! : 1)), 0, 0, 0, 0, 0, 0, 0]),
  ]);
  return ({ points, faces }) => {
    const out = Float32Array.from(points);
    for (let at = 0; at < points.length; at += 3) {
      const own = [points[at]!, points[at + 1]!, points[at + 2]!] as Point;
      const share = ease(1.08, 1.19, own[1]);
      if (share > 0) {
        [0, 1, 2].forEach((axis) => {
          let moved = bend[count]![axis]! + own[0] * bend[count + 1]![axis]!
            + own[1] * bend[count + 2]![axis]! + own[2] * bend[count + 3]![axis]!;
          pairs.forEach(([other], index) => {
            moved += bend[index]![axis]! * Math.hypot(
              own[0] - other[0],
              own[1] - other[1],
              own[2] - other[2],
            );
          });
          out[at + axis] = own[axis]! + moved * share;
        });
      }
    }
    return { points: out, faces };
  };
}

/** Two round eyes behind the lids of a body: the white, and the iris in front of it. */
export function eyesOf(body: Body): { tone: 'eye' | 'iris' | 'pupil'; mesh: Mesh }[] {
  const rings = 40;
  const lists: Record<'eye' | 'iris' | 'pupil', [number[], number[]]> = { eye: [[], []], iris: [[], []], pupil: [[], []] };
  (['l', 'r'] as const).forEach((side) => {
    const middle = seatOf(body, side);
    const size = 0.0242;
    const at = (ring: number, turn: number): Point => {
      const open = (ring / rings) * Math.PI * 0.75;
      const around = (turn / rings) * Math.PI * 2;
      // The iris lies a little flat behind the cornea.
      const flat = open < 0.42 ? 0.985 : 1;
      return [middle[0] + Math.sin(open) * Math.cos(around) * size,
        middle[1] + Math.sin(open) * Math.sin(around) * size,
        middle[2] + Math.cos(open) * size * flat];
    };
    for (let ring = 0; ring < rings; ring += 1) {
      const open = ((ring + 0.5) / rings) * Math.PI * 0.75;
      const [list, faces] = lists[(open < 0.18 && 'pupil') || (open < 0.46 ? 'iris' : 'eye')];
      for (let turn = 0; turn < rings; turn += 1) {
        const start = list.length / 3;
        ([[0, 0], [1, 0], [1, 1], [0, 1]] as const)
          .forEach(([out, on]) => { list.push(...at(ring + out, turn + on)); });
        faces.push(start, start + 1, start + 2, start, start + 2, start + 3);
      }
    }
  });
  return (['eye', 'iris', 'pupil'] as const)
    .map((tone) => ({ tone, mesh: weld(...lists[tone]) }));
}
