/** A triangle mesh in the axes of the scene: Y up, Z to the front, X to the body's left. */
export type Mesh = { points: Float32Array; faces: Uint32Array };
export type AtlasPart = { file: string; name: string; mesh: Mesh };

/** Millimeters of the atlas to units of the scene, which draws the body 3.18 units tall. */
export const SCALE = 3.18 / 1719.5;
const FEET = -78.12;
const GROUND = -1.55;

/** From the axes of the atlas (Z up, Y to the back) to the ones of the scene. */
export const place = (x: number, y: number, z: number): [number, number, number] => (
  [x * SCALE, (z - FEET) * SCALE + GROUND, -(y + 90) * SCALE]);

/** Joins corners that share one place, so the simplifier sees one closed surface. */
export function weld(points: ArrayLike<number>, faces: ArrayLike<number>): Mesh {
  const seen = new Map<string, number>();
  const kept: number[] = [];
  const to = new Uint32Array(points.length / 3);
  for (let at = 0; at < to.length; at += 1) {
    const corner = [points[at * 3]!, points[at * 3 + 1]!, points[at * 3 + 2]!];
    const key = corner.map((value) => Math.round(value * 1e5)).join();
    let found = seen.get(key);
    if (found === undefined) {
      found = kept.length / 3;
      seen.set(key, found);
      kept.push(...corner);
    }
    to[at] = found;
  }
  const list: number[] = [];
  for (let at = 0; at < faces.length; at += 3) {
    const [a, b, c] = [to[faces[at]!]!, to[faces[at + 1]!]!, to[faces[at + 2]!]!];
    if (a !== b && b !== c && a !== c) list.push(a, b, c);
  }
  return { points: Float32Array.from(kept), faces: Uint32Array.from(list) };
}

/** Reads one OBJ file of the atlas: its name is in the header, its faces are triangles. */
export function readPart(file: string, text: string): AtlasPart {
  const name = /English name : (.*)/u.exec(text)?.[1]?.trim() ?? '';
  const points: number[] = [];
  const faces: number[] = [];
  text.split('\n').forEach((line) => {
    if (line.startsWith('v ')) {
      const [, x, y, z] = line.trim().split(/\s+/u);
      points.push(...place(Number(x), Number(y), Number(z)));
    } else if (line.startsWith('f ')) {
      const corners = line.trim().split(/\s+/u).slice(1)
        .map((corner) => Number.parseInt(corner, 10) - 1);
      for (let at = 1; at < corners.length - 1; at += 1) {
        faces.push(
          corners[0]!,
          corners[at]!,
          corners[at + 1]!,
        );
      }
    }
  });
  return { file, name, mesh: weld(points, faces) };
}

/** One normal a corner, weighted by the area of its faces. */
export function normalsOf({ points, faces }: Mesh): Float32Array {
  const normals = new Float32Array(points.length);
  for (let at = 0; at < faces.length; at += 3) {
    const [a, b, c] = [faces[at]! * 3, faces[at + 1]! * 3, faces[at + 2]! * 3];
    const [ux, uy, uz] = [points[b]! - points[a]!, points[b + 1]! - points[a + 1]!,
      points[b + 2]! - points[a + 2]!];
    const [vx, vy, vz] = [points[c]! - points[a]!, points[c + 1]! - points[a + 1]!,
      points[c + 2]! - points[a + 2]!];
    const way = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    [a, b, c]
      .forEach((corner) => way.forEach((value, axis) => { normals[corner + axis]! += value; }));
  }
  for (let at = 0; at < normals.length; at += 3) {
    const size = Math.hypot(normals[at]!, normals[at + 1]!, normals[at + 2]!) || 1;
    normals[at]! /= size;
    normals[at + 1]! /= size;
    normals[at + 2]! /= size;
  }
  return normals;
}

/** One step towards the long way of a spread of points. */
const turned = (spread: readonly number[], way: readonly number[]): number[] => {
  const next = [0, 1, 2].map((row) => (
    [0, 1, 2].reduce((sum, column) => sum + spread[row * 3 + column]! * way[column]!, 0)));
  const size = Math.hypot(...next) || 1;
  return next.map((value) => value / size);
};

/**
 * Where each corner lies in the grain of a muscle: two places across the fibers, one along them,
 * and how much of a tendon it is. Both ends of the long way of a muscle turn into tendon.
 */
export function fibersOf({ points }: Mesh): Float32Array {
  const count = points.length / 3;
  const center = [0, 0, 0];
  points.forEach((value, index) => { center[index % 3]! += value / count; });
  const spread = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (let at = 0; at < points.length; at += 3) {
    const own = [0, 1, 2].map((axis) => points[at + axis]! - center[axis]!);
    own.forEach((left, row) => own
      .forEach((right, column) => { spread[row * 3 + column]! += left * right; }));
  }
  let way = [0.3, 0.9, 0.2];
  for (let turn = 0; turn < 60; turn += 1) {
    way = turned(spread, way);
  }
  const flat = Math.abs(way[1]!) < 0.9 ? [way[2]!, 0, -way[0]!] : [0, -way[2]!, way[1]!];
  const wide = Math.hypot(...flat) || 1;
  const first = flat.map((value) => value / wide);
  const second = [
    way[1]! * first[2]! - way[2]! * first[1]!, way[2]! * first[0]! - way[0]! * first[2]!,
    way[0]! * first[1]! - way[1]! * first[0]!,
  ];
  const on = (axis: readonly number[], index: number) => (
    axis.reduce((sum, value, at) => sum + value * (points[index * 3 + at]! - center[at]!), 0));
  const along = Array.from({ length: count }, (_, index) => on(way, index));
  const [low, high] = along
    .reduce(
      ([least, most], value) => [Math.min(least, value), Math.max(most, value)],
      [Infinity, -Infinity],
    );
  const fibers = new Float32Array(count * 4);
  along.forEach((value, index) => {
    const end = Math.abs(((value - low) / (high - low || 1)) * 2 - 1);
    fibers.set(
      [on(first, index), on(second, index), value, Math.max(0, (end - 0.72) / 0.28)],
      index * 4,
    );
  });
  return fibers;
}
