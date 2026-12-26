import { gunzipSync } from 'node:zlib';
import { normalsOf, type Mesh } from './mesh.ts';

type Point = [number, number, number];
type Affine = { from: Point; to: Point; turn: number[] };
/** The corners of a body with skin: places, the point of the photograph for each one, and faces. */
export type Person = { points: Float32Array; photo: Float32Array; faces: Uint32Array };

/** The landmarks of a body, in the axes of the scene. */
export type Landmarks = Record<
'pelvis' | 'neck' | 'shoulder' | 'elbow' | 'wrist' | 'finger' | 'thumb' | 'hip' | 'knee' | 'ankle' | 'toe', Point>;

const minus = (a: readonly number[], b: readonly number[]): Point => (
  [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!]);
const dot = (a: readonly number[], b: readonly number[]) => (
  a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!);
const cross = (a: readonly number[], b: readonly number[]): Point => [
  a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
const unit = (a: readonly number[]): Point => {
  const size = Math.hypot(...a) || 1;
  return [a[0]! / size, a[1]! / size, a[2]! / size];
};
const mirror = ([x, y, z]: Point): Point => [-x, y, z];

/** The frame of a bone: along it, towards `side`, and across both. */
const frame = (along: readonly number[], side: readonly number[]): [Point, Point, Point] => {
  const first = unit(along);
  const across = unit(cross(first, side));
  return [first, cross(across, first), across];
};

/** The lowest and the highest place of the head, above the chin, on each axis. */
export type Box = { low: Point; high: Point };

export type Source = {
  points: number[][]; photo: number[][]; corners: [number, number][][]; joints: Map<string, Point>;
};

/** Reads the body of the base mesh, and the middle of each cube that marks a joint. */
export function readBase(
  text: string,
  targets: readonly { bytes: Uint8Array; share: number }[],
): Source {
  const points: number[][] = [];
  const photo: number[][] = [];
  const corners: [number, number][][] = [];
  const cubes = new Map<string, Set<number>>();
  let group = '';
  text.split('\n').forEach((line) => {
    const [kind, ...rest] = line.trim().split(/\s+/u);
    if (kind === 'v') points.push(rest.map(Number));
    else if (kind === 'vt') photo.push(rest.map(Number));
    else if (kind === 'g') group = rest[0]!;
    else if (kind === 'f') {
      const face = rest.map((corner): [number, number] => {
        const [place, own] = corner.split('/');
        return [Number(place) - 1, Number(own) - 1];
      });
      if (group === 'body') corners.push(face);
      if (group.startsWith('joint-')) {
        const own = cubes.get(group) ?? new Set();
        face.forEach(([place]) => own.add(place));
        cubes.set(group, own);
      }
    }
  });
  targets.forEach(({ bytes, share }) => {
    // A target is a text file, packed or not.
    const open = bytes[0] === 0x1f ? gunzipSync(bytes) : bytes;
    new TextDecoder().decode(open).split('\n').forEach((line) => {
      if (!line || line.startsWith('#')) return;
      const [index, ...way] = line.trim().split(/\s+/u).map(Number);
      way.forEach((value, axis) => { points[index!]![axis]! += value * share; });
    });
  });
  const joints = new Map([...cubes].map(([name, own]): [string, Point] => {
    const all = [...own].map((index) => points[index]!);
    return [name.slice(6), [0, 1, 2]
      .map((axis) => all.reduce((sum, at) => sum + at[axis]! / all.length, 0)) as Point];
  }));
  return {
    points, photo, corners, joints,
  };
}

/** The lowest and the highest place of the head of the open body, from the chin up. */
export function headOf({ points, corners, joints }: Source): Box {
  const chin = joints.get('jaw')![1];
  const own: Box = { low: [Infinity, Infinity, Infinity], high: [-Infinity, -Infinity, -Infinity] };
  new Set(corners.flatMap((face) => face.map(([index]) => index))).forEach((index) => {
    const at = points[index]!;
    if (at[1]! < chin) return;
    [0, 1, 2].forEach((axis) => {
      own.low[axis] = Math.min(own.low[axis]!, at[axis]!);
      own.high[axis] = Math.max(own.high[axis]!, at[axis]!);
    });
  });
  return own;
}

/** The head of the open body, moved and sized to the head of the atlas without a turn. */
const fitted = (source: Source, goal: Box): Affine => {
  const own = headOf(source);
  const size = (goal.high[2] - goal.low[2]) / (own.high[2] - own.low[2]);
  const middle = ({ low, high }: Box): Point => [0, high[1], (low[2] + high[2]) / 2];
  return { from: middle(own), to: middle(goal), turn: [size, 0, 0, 0, size, 0, 0, 0, size] };
};

/** The joints of the open body, before it takes a pose. */
export function landmarksOf(source: Source): Landmarks {
  const joint = (name: string) => source.joints.get(name)!;
  return {
    pelvis: joint('pelvis'),
    neck: joint('neck'),
    shoulder: joint('l-shoulder'),
    elbow: joint('l-elbow'),
    wrist: joint('l-hand'),
    finger: joint('l-finger-3-4'),
    thumb: joint('l-finger-2-1'),
    hip: joint('l-upper-leg'),
    knee: joint('l-knee'),
    ankle: joint('l-ankle'),
    toe: joint('l-toe-2-4'),
  };
}

/** The bone chains that carry the skin, from the bones of the rig. */
const carriers: [RegExp, string][] = [
  [/^(upperarm|deltoid)/u, 'upperarm'], [/^lowerarm01/u, 'forearm'], [/^lowerarm02/u, 'forearm2'],
  [/^(wrist|metacarpal|finger)/u, 'hand'], [/^upperleg/u, 'thigh'], [/^lowerleg/u, 'shin'],
  [/^(foot|toe)/u, 'foot'],
  [/^neck01/u, 'neck01'], [/^neck02/u, 'neck02'], [/^neck03/u, 'neck03'],
  [/^(head|jaw|eye|or[bi]|orbicularis|oculi|levator|temporalis|risorius|special|tongue)/u, 'head'],
];

/**
 * Bends the open body of MakeHuman into the pose of the atlas: every bone keeps its shape, turns
 * to the way of the same bone there, and takes its length.
 */
export function posed(
  source: Source,
  weights: Record<string, [number, number][]>,
  bones: Omit<Landmarks, 'pelvis' | 'neck'>,
  skull: Box,
): { points: Float32Array; carried: string[] } {
  const own = landmarksOf(source);
  const far = (a: Point, b: Point) => Math.hypot(...minus(a, b));
  // The trunk stands between the hip and the shoulder of the atlas, as it does in the open body.
  const tall = (bones.shoulder[1] - bones.hip[1]) / (own.shoulder[1] - own.hip[1]);
  const deep = (bones.shoulder[2] + bones.hip[2] - tall * (own.shoulder[2] + own.hip[2])) / 2;
  const seated = ([, y, z]: Point): Point => (
    [0, bones.hip[1] + tall * (y - own.hip[1]), deep + tall * z]);
  const goal: Landmarks = { ...bones, pelvis: seated(own.pelvis), neck: seated(own.neck) };
  const size = far(goal.pelvis, goal.neck) / far(own.pelvis, own.neck);
  const bone = (
    from: keyof Landmarks,
    to: keyof Landmarks,
    sides: [readonly number[], readonly number[]],
    wide = size,
  ): Affine => {
    const before = frame(minus(own[to], own[from]), sides[0]);
    const after = frame(minus(goal[to], goal[from]), sides[1]);
    const long = far(goal[to], goal[from]) / far(own[to], own[from]);
    const turn = Array.from({ length: 9 }, (_, at) => {
      const [row, column] = [Math.floor(at / 3), at % 3];
      return [long, wide, wide].reduce((sum, scale, axis) => (
        sum + after[axis]![row]! * scale * before[axis]![column]!), 0);
    });
    return { from: own[from], to: goal[from], turn };
  };
  const front: [Point, Point] = [[0, 0, 1], [0, 0, 1]];
  const palm: [Point, Point] = [minus(own.thumb, own.wrist), minus(goal.thumb, goal.wrist)];
  const upper = bone('shoulder', 'elbow', front);
  const fore = bone('elbow', 'wrist', front);
  const twisted = bone('elbow', 'wrist', palm);
  const trunk = bone('pelvis', 'neck', front);
  const head = fitted(source, skull);
  const between = (share: number): Affine => {
    // Both maps, seen from the joint of the neck, so a bone between them bends and never breaks.
    const seen = ({ from, to, turn }: Affine): Point => [0, 1, 2].map((axis) => (
      to[axis]! + dot(turn.slice(axis * 3, axis * 3 + 3), minus(own.neck, from)))) as Point;
    const [below, above] = [seen(trunk), seen(head)];
    return {
      from: own.neck,
      to: below.map((value, axis) => value + (above[axis]! - value) * share) as Point,
      turn: trunk.turn.map((value, at) => value + (head.turn[at]! - value) * share),
    };
  };
  const left: Record<string, Affine> = {
    trunk,
    head,
    neck01: between(0.25),
    neck02: between(0.5),
    neck03: between(0.78),
    upperarm: upper,
    forearm: fore,
    forearm2: { ...fore, turn: fore.turn.map((value, at) => (value + twisted.turn[at]!) / 2) },
    hand: bone('wrist', 'finger', palm),
    thigh: bone('hip', 'knee', front),
    shin: bone('knee', 'ankle', front),
    foot: bone('ankle', 'toe', [[0, 1, 0], [0, 1, 0]]),
  };
  const flip = ({ from, to, turn }: Affine): Affine => ({
    from: mirror(from),
    to: mirror(to),
    turn: turn.map((value, at) => (((at % 3 === 0) !== (at < 3)) ? -value : value)),
  });
  const moved = source.points.map(() => [0, 0, 0, 0]);
  const most = source.points.map(() => ({ name: 'trunk', share: 0 }));
  Object.entries(weights).forEach(([name, list]) => {
    const owner = carriers.find(([test]) => test.test(name))?.[1] ?? 'trunk';
    const carrier = left[owner]!;
    const { from, to, turn } = name.endsWith('.R') ? flip(carrier) : carrier;
    list.forEach(([index, share]) => {
      const way = minus(source.points[index]!, from);
      const sum = moved[index]!;
      [0, 1, 2].forEach((axis) => {
        sum[axis]! += share * (to[axis]! + dot(turn.slice(axis * 3, axis * 3 + 3), way));
      });
      sum[3]! += share;
      if (share > most[index]!.share) most[index] = { name: owner, share };
    });
  });
  return {
    carried: most.map(({ name }) => name),
    points: Float32Array.from(moved.flatMap(([x, y, z, share], index) => {
      if (share! > 0.01) return [x! / share!, y! / share!, z! / share!];
      const way = minus(source.points[index]!, trunk.from);
      return [0, 1, 2].map((axis) => (
        trunk.to[axis]! + dot(trunk.turn.slice(axis * 3, axis * 3 + 3), way)));
    })),
  };
}

/** The middle of the points of some parts between two shares of their height. */
export function slice(meshes: readonly Mesh[], from: number, to: number): Point {
  const heights = meshes.flatMap(({ points }) => (
    Array.from({ length: points.length / 3 }, (_, at) => points[at * 3 + 1]!)));
  const [low, high] = heights.reduce(
    ([a, b], y) => [Math.min(a, y), Math.max(b, y)],
    [Infinity, -Infinity],
  );
  const sum = [0, 0, 0, 0];
  meshes.forEach(({ points }) => {
    for (let at = 0; at < points.length; at += 3) {
      const share = (points[at + 1]! - low) / (high - low);
      if (share >= from && share <= to) {
        [0, 1, 2].forEach((axis) => { sum[axis]! += points[at + axis]!; });
        sum[3]! += 1;
      }
    }
  });
  return [sum[0]! / sum[3]!, sum[1]! / sum[3]!, sum[2]! / sum[3]!];
}

/** Splits every face in four and rounds the surface (Catmull and Clark), keeping the photograph. */
export function rounded(
  points: ArrayLike<number>,
  photo: readonly number[][],
  corners: readonly [number, number][][],
): { points: number[]; photo: number[][]; corners: [number, number][][] } {
  const at = (index: number): Point => [
    points[index * 3]!, points[index * 3 + 1]!, points[index * 3 + 2]!,
  ];
  const next: number[][] = Array.from({ length: points.length / 3 }, (_, index) => at(index));
  const own: number[][] = photo.map((value) => [...value]);
  const mean = (list: readonly (readonly number[])[]) => (
    list[0]!.map((_, axis) => list.reduce((sum, value) => sum + value[axis]! / list.length, 0)));
  const centers = corners.map((face) => mean(face.map(([index]) => at(index))));
  type Edge = { ends: [number, number]; faces: number[]; index: number };
  const edges = new Map<string, Edge>();
  corners.forEach((face, number) => face.forEach(([from], place) => {
    const to = face[(place + 1) % face.length]![0];
    const key = from < to ? `${from}_${to}` : `${to}_${from}`;
    const edge = edges.get(key) ?? { ends: [from, to], faces: [], index: 0 };
    edge.faces.push(number);
    edges.set(key, edge);
  }));
  const around = next.map(() => ({ faces: [] as number[], edges: [] as Edge[] }));
  corners.forEach((face, number) => face.forEach(([index]) => around[index]!.faces.push(number)));
  edges.forEach((edge) => {
    const { ends, faces } = edge;
    ends.forEach((index) => around[index]!.edges.push(edge));
    const middle = mean(ends.map(at));
    Object.assign(edge, { index: next.length });
    next.push(faces.length === 2
      ? mean([at(ends[0]), at(ends[1]), ...faces.map((face) => centers[face]!)]) : middle);
  });
  const seated = around.map(({ faces, edges: near }, index) => {
    const open = near.filter((edge) => edge.faces.length < 2);
    if (!near.length) return at(index);
    if (open.length) {
      const sides = open.map(({ ends }) => mean(ends.map(at)));
      return mean([at(index), at(index), ...sides]);
    }
    const count = faces.length;
    const face = mean(faces.map((number) => centers[number]!));
    const edge = mean(near.map(({ ends }) => mean(ends.map(at))));
    return at(index).map((value, axis) => (
      (face[axis]! + 2 * edge[axis]! + (count - 3) * value) / count));
  });
  seated.forEach((value, index) => { next[index] = value as number[]; });
  const split = new Map<string, number>();
  const list: [number, number][][] = [];
  corners.forEach((face, number) => {
    const center = next.push(centers[number]!) - 1;
    const shown = own.push(mean(face.map(([, index]) => photo[index]!))) - 1;
    const sides = face.map(([from, first], place): [number, number] => {
      const [to, second] = face[(place + 1) % face.length]!;
      const key = first < second ? `${first}_${second}` : `${second}_${first}`;
      const half = split.get(key) ?? own.push(mean([photo[first]!, photo[second]!])) - 1;
      split.set(key, half);
      return [edges.get(from < to ? `${from}_${to}` : `${to}_${from}`)!.index, half];
    });
    face.forEach((corner, place) => {
      list.push([corner, sides[place]!, [center, shown], sides.at(place - 1)!]);
    });
  });
  return { points: next.flat(), photo: own, corners: list };
}

/** One corner for each pair of a place and a point of the photograph, in triangles. */
export function cornersOf(
  points: ArrayLike<number>,
  photo: readonly number[][],
  corners: readonly [number, number][][],
): Person & { places: Uint32Array } {
  const seen = new Map<string, number>();
  const places: number[] = [];
  const shown: number[] = [];
  const faces: number[] = [];
  corners.forEach((face) => {
    const own = face.map(([place, at]) => {
      const key = `${place}_${at}`;
      const known = seen.get(key);
      if (known !== undefined) return known;
      seen.set(key, places.length);
      shown.push(photo[at]![0]!, 1 - photo[at]![1]!);
      return places.push(place) - 1;
    });
    for (let at = 1; at < own.length - 1; at += 1) faces.push(own[0]!, own[at]!, own[at + 1]!);
  });
  return {
    points: Float32Array.from(places.flatMap((place) => [
      points[place * 3]!, points[place * 3 + 1]!, points[place * 3 + 2]!])),
    photo: Float32Array.from(shown),
    faces: Uint32Array.from(faces),
    places: Uint32Array.from(places),
  };
}

/** A piece that MakeHuman ties to the body: eyes, brows, lashes, or hair (`.mhclo` and `.obj`). */
export function piece(clothes: string, shape: string, source: Source, points: ArrayLike<number>) {
  const lines = clothes.split('\n');
  const scale = ['x', 'y', 'z'].map((axis, at) => {
    const [, from, to, size] = lines.find((line) => line.startsWith(`${axis}_scale`))!.split(/\s+/u).map(Number);
    return Math.abs(points[from! * 3 + at]! - points[to! * 3 + at]!) / size!;
  });
  const start = lines.findIndex((line) => line.startsWith('verts 0'));
  const places: number[] = [];
  for (let at = start + 1; at < lines.length; at += 1) {
    const row = lines[at]!.trim().split(/\s+/u).map(Number);
    if (row.length < 9 || row.some(Number.isNaN)) {
      // A line of settings may stand before the first place; the one after the last ends the list.
      if (places.length && lines[at]!.trim() && row.length !== 1) break;
      if (row.length === 1 && lines[at]!.trim() && !Number.isNaN(row[0])) {
        [0, 1, 2].forEach((axis) => places.push(points[row[0]! * 3 + axis]!));
      }
    } else {
      [0, 1, 2].forEach((axis) => places.push([0, 1, 2].reduce((sum, corner) => (
        sum + points[row[corner]! * 3 + axis]! * row[corner + 3]!
      ), 0) + row[6 + axis]! * scale[axis]!));
    }
  }
  const photo: number[][] = [];
  const corners: [number, number][][] = [];
  shape.split('\n').forEach((line) => {
    const [kind, ...rest] = line.trim().split(/\s+/u);
    if (kind === 'vt') photo.push(rest.map(Number));
    if (kind === 'f') {
      corners.push(rest.map((corner): [number, number] => {
        const [place, own] = corner.split('/').map(Number);
        return [place! - 1, own! - 1];
      }));
    }
  });
  return cornersOf(places, photo, corners);
}

/** How far a place of the scene is inside the clothes; under zero it is skin. */
export type Cloth = (x: number, y: number, z: number) => number;

/**
 * Dresses the rounded body: its surface under the cloth stands off the skin and closes over the
 * folds under it. Answers with the edge of the cloth: more than a half is dressed.
 */
export function dressed(
  body: { points: number[]; corners: readonly [number, number][][] },
  carried: readonly string[],
  covers: Cloth,
): Float32Array {
  const { points, corners } = body;
  const count = points.length / 3;
  const near: number[][] = Array.from({ length: count }, () => []);
  corners.forEach((face) => face.forEach(([place], at) => {
    near[place]!.push(face[(at + 1) % face.length]![0], face.at(at - 1)![0]);
  }));
  const own = Array.from({ length: count }, (_, at) => {
    const name = carried[at];
    return name === undefined ? null : ['trunk', 'thigh', 'shin'].includes(name);
  });
  // A new place of the rounded body takes the side of the old ones around it.
  for (let turn = 0; turn < 4; turn += 1) {
    own.forEach((value, at) => {
      if (value !== null) return;
      const known = near[at]!.map((other) => own[other]).filter((other) => other !== null);
      if (known.length) own[at] = known.filter(Boolean).length * 2 >= known.length;
    });
  }
  const edge = Float32Array.from(own, (value, at) => (value ? Math.max(0, Math.min(1, 0.5
    + covers(points[at * 3]!, points[at * 3 + 1]!, points[at * 3 + 2]!) * 6)) : 0));
  const inside = own.flatMap((value, at) => (
    value && covers(points[at * 3]!, points[at * 3 + 1]!, points[at * 3 + 2]!) > 0 ? [at] : []));
  const faces = Uint32Array.from(corners.flatMap(([a, b, c, d]) => (
    [a![0], b![0], c![0], a![0], c![0], d![0]])));
  for (let turn = 0; turn < 14; turn += 1) {
    const next = inside.map((at) => [0, 1, 2].map((axis) => (
      near[at]!.reduce((sum, other) => sum + points[other * 3 + axis]! / near[at]!.length, 0))));
    inside.forEach((at, order) => [0, 1, 2].forEach((axis) => {
      points[at * 3 + axis] = (points[at * 3 + axis]! + next[order]![axis]!) / 2;
    }));
  }
  const ways = normalsOf({ points: Float32Array.from(points), faces });
  inside.forEach((at) => [0, 1, 2].forEach((axis) => {
    points[at * 3 + axis]! += ways[at * 3 + axis]! * 0.014;
  }));
  return edge;
}
