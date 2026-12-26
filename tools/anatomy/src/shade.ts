import type { Mesh } from './mesh.ts';

const CELL = 0.0042;
const LOW = [-0.72, -1.62, -0.42] as const;
const SIZE = [343, 780, 200] as const;
/** How many cells out a ray looks, and how much a hit there darkens. */
const LOOKS = [[2.6, 1], [4.5, 0.9], [7.5, 0.7], [12, 0.45], [18, 0.25]] as const;
const RAYS = Array.from({ length: 20 }, (_, index) => {
  const up = Math.sqrt((index + 0.5) / 20);
  const turn = index * 2.39996;
  const flat = Math.sqrt(1 - up * up);
  return [Math.cos(turn) * flat, Math.sin(turn) * flat, up] as const;
});

/** The space the surfaces of one picture take, to shade what stands close to something else. */
export default class Shade {
  readonly #taken = new Uint8Array(SIZE[0] * SIZE[1] * SIZE[2]);

  constructor(meshes: readonly Mesh[]) {
    meshes.forEach(({ points, faces }) => {
      for (let at = 0; at < faces.length; at += 3) {
        const [a, b, c] = [faces[at]! * 3, faces[at + 1]! * 3, faces[at + 2]! * 3];
        const long = Math.max(
          Math.hypot(
            points[a]! - points[b]!,
            points[a + 1]! - points[b + 1]!,
            points[a + 2]! - points[b + 2]!,
          ),
          Math.hypot(
            points[a]! - points[c]!,
            points[a + 1]! - points[c + 1]!,
            points[a + 2]! - points[c + 2]!,
          ),
        );
        const cuts = Math.max(1, Math.min(80, Math.ceil(long / CELL)));
        for (let i = 0; i <= cuts; i += 1) {
          for (let j = 0; j <= cuts - i; j += 1) {
            const [u, v] = [i / cuts, j / cuts];
            const w = 1 - u - v;
            const cell = Shade.#cell(
              points[a]! * w + points[b]! * u + points[c]! * v,
              points[a + 1]! * w + points[b + 1]! * u + points[c + 1]! * v,
              points[a + 2]! * w + points[b + 2]! * u + points[c + 2]! * v,
            );
            if (cell >= 0) this.#taken[cell] = 1;
          }
        }
      }
    });
  }

  static #cell(x: number, y: number, z: number): number {
    const [i, j, k] = [Math.round((x - LOW[0]) / CELL), Math.round((y - LOW[1]) / CELL),
      Math.round((z - LOW[2]) / CELL)];
    if (i < 0 || j < 0 || k < 0 || i >= SIZE[0] || j >= SIZE[1] || k >= SIZE[2]) return -1;
    return i + SIZE[0] * (j + SIZE[1] * k);
  }

  /** How open each corner in use is, from 0 to 1. */
  of(points: Float32Array, normals: Float32Array, faces: Uint32Array): Float32Array {
    const open = new Float32Array(points.length / 3).fill(-1);
    faces.forEach((corner) => {
      if (open[corner]! >= 0) return;
      const at = corner * 3;
      const [nx, ny, nz] = [normals[at]!, normals[at + 1]!, normals[at + 2]!];
      const side = Math.abs(ny) < 0.9 ? [nz, 0, -nx] : [0, -nz, ny];
      const size = Math.hypot(...side) || 1;
      const [ax, ay, az] = side.map((value) => value / size) as [number, number, number];
      const [bx, by, bz] = [ny * az - nz * ay, nz * ax - nx * az, nx * ay - ny * ax];
      let dark = 0;
      RAYS.forEach(([u, v, w]) => {
        const way = [ax * u + bx * v + nx * w, ay * u + by * v + ny * w, az * u + bz * v
          + nz * w] as const;
        const hit = LOOKS.find(([far]) => {
          const cell = Shade.#cell(
            points[at]! + (nx * 1.2 + way[0] * far) * CELL,
            points[at + 1]! + (ny * 1.2 + way[1] * far) * CELL,
            points[at + 2]! + (nz * 1.2 + way[2] * far) * CELL,
          );
          return cell >= 0 && this.#taken[cell] === 1;
        });
        dark += hit?.[1] ?? 0;
      });
      open[corner] = 1 - dark / RAYS.length;
    });
    return open.map((value) => Math.max(0, value));
  }
}
