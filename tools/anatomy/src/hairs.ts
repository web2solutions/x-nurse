import type { Body } from './bodies.ts';
import { normalsOf } from './mesh.ts';

type Point = [number, number, number];
/** How dense the hair is at a place of the open mesh, from 0 to 1, and the way it grows there. */
export type Growth = {
  dense: (x: number, y: number, z: number) => number;
  way: (x: number, y: number, z: number) => Point;
  count: number; long: number; wide: number;
};

const ease = (low: number, high: number, value: number): number => {
  const share = Math.max(0, Math.min(1, (value - low) / (high - low)));
  return share * share * (3 - 2 * share);
};

/** An even stream of numbers that is the same on every build. */
const stream = () => {
  let state = 20261225;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
};

const down: Growth['way'] = (x) => [x * 0.12, -1, 0.25];
/** The beard of a man, with its moustache. */
export const beard: Growth = {
  count: 12000,
  long: 0.0115,
  wide: 0.0009,
  way: down,
  dense: (x, y, z) => {
    const side = Math.abs(x);
    const lips = Math.hypot(side / 0.27, (y - 6.61) / 0.12);
    // From the sideburn down to the jaw, and over the lip up to the nose.
    const top = 6.84 + Math.max(0, side - 0.4) * 0.9;
    const cheek = ease(top + 0.05, top - 0.12, y) * ease(6.02, 6.2, y) * ease(0.6, 0.78, z);
    return (side > 0.62 && y > 7 ? 0 : cheek) * ease(1, 1.35, lips) * (y > 7.25 ? 0 : 1);
  },
};
/** The coarse hair that grows on the chin and over the lip of a woman. */
export const coarse: Growth = {
  count: 850,
  long: 0.012,
  wide: 0.0009,
  way: down,
  dense: (x, y, z) => {
    const side = Math.abs(x);
    const lip = ease(0.3, 0.12, side) * ease(6.72, 6.76, y) * ease(6.88, 6.82, y)
      * ease(1.35, 1.45, z);
    const chin = ease(0.46, 0.2, side) * ease(6.52, 6.44, y) * ease(6.1, 6.22, y)
      * ease(0.9, 1.15, z);
    return Math.max(lip * 0.9, chin);
  },
};
/** The line of coarse hair on the belly of a woman. */
export const belly: Growth = {
  count: 900,
  long: 0.02,
  wide: 0.0012,
  way: (x) => [-x * 0.6, -1, 0.3],
  dense: (x, y, z) => ease(0.26, 0.05, Math.abs(x)) * ease(0.35, 0.6, y) * ease(2.5, 1.9, y)
    * ease(0.5, 0.8, z),
};

/** Short hairs that stand on the skin of a body: each one is a thin blade that bends. */
export function hairsOf({ smooth, open, mesh }: Body, growth: Growth) {
  const next = stream();
  const ways = normalsOf(mesh);
  const at = (list: ArrayLike<number>, index: number): Point => (
    [list[index * 3]!, list[index * 3 + 1]!, list[index * 3 + 2]!]);
  const mix = (
    list: ArrayLike<number>,
    own: readonly number[],
    share: readonly number[],
  ): Point => (
    [0, 1, 2].map((axis) => own.reduce((sum, index, corner) => (
      sum + list[index * 3 + axis]! * share[corner]!), 0)) as Point);
  let whole = 0;
  const areas: { own: number[]; until: number }[] = [];
  for (let face = 0; face < mesh.faces.length; face += 3) {
    const own = [...mesh.faces.subarray(face, face + 3)];
    const [x, y, z] = mix(open, own, [1 / 3, 1 / 3, 1 / 3]);
    const dense = growth.dense(x, y, z);
    if (dense > 0.01) {
      const [a, b, c] = own.map((index) => at(smooth.points, index)) as [Point, Point, Point];
      const [u, v] = [b, c]
        .map((end) => end.map((value, axis) => value - a[axis]!)) as [Point, Point];
      whole += dense * Math.hypot(
        u[1] * v[2] - u[2] * v[1],
        u[2] * v[0] - u[0] * v[2],
        u[0] * v[1] - u[1] * v[0],
      );
      areas.push({ own, until: whole });
    }
  }
  const [points, normals, faces] = [[], [], []] as [number[], number[], number[]];
  for (let hair = 0; hair < growth.count; hair += 1) {
    const goal = next() * whole;
    let [low, high] = [0, areas.length - 1];
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (areas[middle]!.until < goal) low = middle + 1; else high = middle;
    }
    let [s, t] = [next(), next()];
    if (s + t > 1) [s, t] = [1 - s, 1 - t];
    const { own } = areas[low]!;
    const share = [1 - s - t, s, t];
    const root = mix(smooth.points, own, share);
    const up = mix(ways, own, share);
    const plain = mix(open, own, share);
    const lean = growth.way(...plain).map((value) => value + (next() - 0.5) * 0.7);
    // Along the skin, lifted a little, and lower at the tip.
    const along = lean.reduce((sum, value, axis) => sum + value * up[axis]!, 0);
    const flat = lean.map((value, axis) => value - up[axis]! * along);
    const size = Math.hypot(...flat) || 1;
    const side = [up[1] * flat[2]! - up[2] * flat[1]!, up[2] * flat[0]! - up[0] * flat[2]!,
      up[0] * flat[1]! - up[1] * flat[0]!].map((value) => value / size);
    const long = growth.long * (0.55 + next() * 0.8);
    const place = (far: number, lift: number, wide: number) => root.map((value, axis) => (
      value + (flat[axis]! / size) * far * long + up[axis]! * lift * long + side[axis]! * wide));
    const start = points.length / 3;
    const { wide } = growth;
    ([[0, -0.05, -0.5], [0, -0.05, 0.5], [0.5, 0.34, -0.4], [0.5, 0.34, 0.4],
      [1, 0.42, 0]] as const)
      .forEach(([far, lift, aside]) => { points.push(...place(far, lift, aside * wide)); });
    for (let corner = 0; corner < 5; corner += 1) normals.push(...up);
    faces.push(...[0, 1, 2, 1, 3, 2, 2, 3, 4].map((corner) => start + corner));
  }
  return {
    points: Float32Array.from(points),
    normals: Float32Array.from(normals),
    faces: Uint32Array.from(faces),
  };
}
