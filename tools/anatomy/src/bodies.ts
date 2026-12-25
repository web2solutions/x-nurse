import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { type AtlasPart, type Mesh } from './mesh.ts';
import {
  headOf, landmarksOf, posed, readBase, rounded, slice, type Box, type Landmarks, type Source,
} from './person.ts';

export type Sex = 'men' | 'women';
type Point = [number, number, number];
type Goal = Omit<Landmarks, 'pelvis' | 'neck'>;

/** A body with skin in the pose of the atlas. */
export type Body = {
  /** Every place of the open mesh, also of its helpers; a piece of hair is tied to them. */
  points: Float32Array;
  source: Source;
  carried: string[];
  /** The rounded skin, and its places on the mesh with no shape, where parts are found. */
  smooth: ReturnType<typeof rounded>;
  open: number[];
  mesh: Mesh;
};

/** How much of each shape of MakeHuman a body takes: trained young adults. */
const shapes: Record<Sex, [string, number][]> = {
  men: [['caucasian-male-young.target.gz', 1], ['universal-male-young-maxmuscle-averageweight.target.gz', 1.35]],
  women: [['caucasian-female-young.target', 1], ['universal-female-young-averagemuscle-averageweight.target', 1],
    ['universal-female-young-maxmuscle-averageweight.target', 0.45]],
};
const GROUND = -1.55;
/** The chin of the atlas. */
const CHIN = 1.25;

/** The skin and the bones of BodyParts3D that give the pose. */
export const bonesOf = [
  'FJ2810', 'FJ3262', 'FJ3277', 'FJ3259', 'FJ3282', 'FJ3186', 'FJ3240', 'FJ3179',
] as const;

/** The joints of the atlas, measured on its bones. */
function goalOf(parts: readonly AtlasPart[]): { bones: Goal; skull: Box } {
  const mesh = (file: string) => parts.find((part) => part.file === `${file}.obj`)!.mesh;
  const [humerus, radius, femur, tibia] = ['FJ3262', 'FJ3277', 'FJ3259', 'FJ3282'].map(mesh) as [Mesh, Mesh, Mesh, Mesh];
  const skull: Box = { low: [9, 9, 9], high: [-9, -9, -9] };
  const { points } = mesh('FJ2810');
  for (let at = 0; at < points.length; at += 3) {
    if (points[at + 1]! >= CHIN) {
      [0, 1, 2].forEach((axis) => {
        skull.low[axis] = Math.min(skull.low[axis]!, points[at + axis]!);
        skull.high[axis] = Math.max(skull.high[axis]!, points[at + axis]!);
      });
    }
  }
  return {
    skull,
    bones: {
      shoulder: slice([humerus], 0.9, 1),
      elbow: slice([humerus], 0, 0.08),
      wrist: slice([radius], 0, 0.08),
      finger: slice([mesh('FJ3186')], 0, 0.4),
      thumb: slice([mesh('FJ3240')], 0, 1),
      hip: slice([femur], 0.9, 1),
      knee: slice([femur], 0, 0.06),
      ankle: slice([tibia], 0.03, 0.12),
      toe: slice([mesh('FJ3179')], 0, 1),
    },
  };
}

/** The joints of a woman in the pose of the atlas: lengths change as between the open bodies. */
function womanOf(
  { bones, skull }: ReturnType<typeof goalOf>,
  man: Source,
  woman: Source,
): ReturnType<typeof goalOf> {
  const [his, hers] = [landmarksOf(man), landmarksOf(woman)];
  const [head, own] = [headOf(man), headOf(woman)];
  const far = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const chain = (from: keyof Goal, to: keyof Goal) => far(hers[from], hers[to])
    / far(his[from], his[to]);
  // Both open bodies stand on their feet: the height of a joint above the sole.
  const sole = (source: Source) => Math.min(...source.corners
    .flatMap((face) => face.map(([index]) => source.points[index]![1]!)));
  const [low, floor] = [sole(man), sole(woman)];
  const tall = (joint: keyof Goal) => (hers[joint][1] - floor) / (his[joint][1] - low);
  const stands = (joint: 'shoulder' | 'hip'): Point => {
    const [x, y, z] = bones[joint];
    return [(x * hers[joint][0]) / his[joint][0], GROUND + (y - GROUND) * tall(joint), z * 0.95];
  };
  const list = { shoulder: stands('shoulder'), hip: stands('hip') } as Goal;
  ([['shoulder', 'elbow'], ['elbow', 'wrist'], ['wrist', 'finger'], ['wrist', 'thumb'], ['hip', 'knee'],
    ['knee', 'ankle'], ['ankle', 'toe']] as const).forEach(([from, to]) => {
    const long = chain(from, to);
    list[to] = [0, 1, 2].map((axis) => (
      list[from][axis]! + (bones[to][axis]! - bones[from][axis]!) * long)) as Point;
  });
  const deep = (own.high[2] - own.low[2]) / (head.high[2] - head.low[2]);
  const top = GROUND + ((skull.high[1] - GROUND) * (own.high[1] - floor)) / (head.high[1] - low);
  const middle = (skull.low[2] + skull.high[2]) / 2;
  const half = ((skull.high[2] - skull.low[2]) / 2) * deep;
  return {
    bones: list,
    skull: { low: [0, 0, middle - half], high: [0, top, middle + half] },
  };
}

/** Reads the open mesh and poses a man and a woman to the atlas (decision 0043). */
export async function readBodies(
  parts: readonly AtlasPart[],
  base: string,
  women: string,
): Promise<Record<Sex, Body>> {
  const text = (file: string) => readFile(path.join(base, file), 'utf8');
  const mesh = await text('base.obj');
  const { weights } = JSON.parse(await text('weights.default.json')) as {
    weights: Record<string, [number, number][]>;
  };
  const read = async (sex: Sex) => readBase(mesh, await Promise.all(shapes[sex]
    .map(async ([file, share]) => ({
      bytes: new Uint8Array(await readFile(path.join(sex === 'men' ? base : women, file))), share,
    }))));
  const plain = readBase(mesh, []);
  const { points: open } = rounded(plain.points.flat(), plain.photo, plain.corners);
  const [man, woman] = await Promise.all([read('men'), read('women')]);
  const his = goalOf(parts);
  const make = (source: Source, { bones, skull }: ReturnType<typeof goalOf>): Body => {
    const { points, carried } = posed(source, weights, bones, skull);
    const smooth = rounded(points, source.photo, source.corners);
    return {
      points,
      source,
      carried,
      smooth,
      open,
      mesh: {
        points: Float32Array.from(smooth.points),
        faces: Uint32Array.from(smooth.corners.flatMap(([a, b, c, d]) => (
          [a![0], b![0], c![0], a![0], c![0], d![0]]))),
      },
    };
  };
  return { men: make(man, his), women: make(woman, womanOf(his, man, woman)) };
}

const CELL = 0.04;

/**
 * How a place inside the man moves to the same place inside the woman: as the skin around it does.
 * The breasts are left out, so the chest muscle under them keeps its shape.
 */
export function womanly(
  { men, women }: Record<Sex, Body>,
): (points: ArrayLike<number>) => Float32Array {
  const used = [...new Set(men.source.corners.flatMap((face) => face.map(([index]) => index)))]
    .filter((index) => {
      const [x, y, z] = men.source.points[index]!;
      return !(Math.abs(x!) > 0.12 && Math.abs(x!) < 1.5 && y! > 3.2 && y! < 4.85 && z! > 0.6);
    });
  const from = Float64Array.from(used.flatMap((index) => [0, 1, 2]
    .map((axis) => men.points[index * 3 + axis]!)));
  const way = Float64Array.from(used.flatMap((index) => [0, 1, 2]
    .map((axis) => women.points[index * 3 + axis]! - men.points[index * 3 + axis]!)));
  const low = [0, 1, 2].map((axis) => from.reduce((least, value, at) => (
    at % 3 === axis ? Math.min(least, value) : least), Infinity) - 0.12);
  const count = [0, 1, 2].map((axis) => Math.ceil((from.reduce((most, value, at) => (
    at % 3 === axis ? Math.max(most, value) : most), -Infinity) + 0.12 - low[axis]!) / CELL) + 1);
  const [wide, tall, deep] = count as Point;
  const grid = new Float32Array(wide * tall * deep * 3);
  for (let node = 0; node < wide * tall * deep; node += 1) {
    const x = low[0]! + (node % wide) * CELL;
    const y = low[1]! + (Math.floor(node / wide) % tall) * CELL;
    const z = low[2]! + Math.floor(node / (wide * tall)) * CELL;
    const sum = [0, 0, 0, 0] as [number, number, number, number];
    for (let at = 0; at < from.length; at += 3) {
      const near = 0.0009 + (from[at]! - x) ** 2 + (from[at + 1]! - y) ** 2
        + (from[at + 2]! - z) ** 2;
      const share = 1 / (near * near);
      sum[0] += way[at]! * share;
      sum[1] += way[at + 1]! * share;
      sum[2] += way[at + 2]! * share;
      sum[3] += share;
    }
    [0, 1, 2].forEach((axis) => { grid[node * 3 + axis] = sum[axis]! / sum[3]; });
  }
  return (points) => {
    const out = new Float32Array(points.length);
    for (let at = 0; at < points.length; at += 3) {
      const spot = [0, 1, 2].map((axis) => Math.max(0, Math.min(
        count[axis]! - 1.001,
        (points[at + axis]! - low[axis]!) / CELL,
      )));
      const [i, j, k] = spot.map(Math.floor) as Point;
      const [u, v, w] = spot.map((value) => value % 1) as Point;
      [0, 1, 2].forEach((axis) => {
        let moved = 0;
        for (let corner = 0; corner < 8; corner += 1) {
          const [a, b] = [corner % 2, Math.floor(corner / 2) % 2] as [number, number];
          const c = Math.floor(corner / 4);
          moved += grid[(i + a + wide * (j + b + tall * (k + c))) * 3 + axis]!
            * (a ? u : 1 - u) * (b ? v : 1 - v) * (c ? w : 1 - w);
        }
        out[at + axis] = points[at + axis]! + moved;
      });
    }
    return out;
  };
}
