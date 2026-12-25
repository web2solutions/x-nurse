import { surfaceOf } from './hull.ts';
import { place, SCALE, type Mesh } from './mesh.ts';

/**
 * What neither atlas has a mesh of, drawn between the parts they have: the thyroid and the spinal
 * cord (decision 0043).
 */
const ease = (from: number, to: number, value: number): number => {
  const share = Math.max(0, Math.min(1, (value - from) / (to - from)));
  return share * share * (3 - 2 * share);
};

/** Two lobes and the bridge between them, in front of the windpipe. */
export function thyroid(): Mesh {
  const lobes = [[17, -101, 1378, 8.5, 9, 23], [-17, -101, 1376, 8.5, 9, 22],
    [0, -113, 1366, 15, 4.5, 8]] as const;
  const size = [76, 46, 76] as const;
  const cell = SCALE;
  const low = place(-38, -78, 1340);
  const field = new Float32Array(size[0] * size[2] * size[1]);
  const [sx, sy, sz] = [size[0], size[2], size[1]];
  for (let z = 0; z < sz; z += 1) {
    for (let y = 0; y < sy; y += 1) {
      for (let x = 0; x < sx; x += 1) {
        const at = [x - 38, -78 - z, 1340 + y] as const;
        const sum = lobes.reduce((total, [cx, cy, cz, rx, ry, rz]) => (
          total + Math.exp(-6 * (Math.hypot(
            (at[0] - cx) / rx,
            (at[1] - cy) / ry,
            (at[2] - cz) / rz,
          ) - 1))), 0);
        field[x + sx * (y + sy * z)] = -Math.log(sum + 1e-9);
      }
    }
  }
  return surfaceOf(field, [sx, sy, sz], low, cell);
}

/** A tube through the canal of the spine, from the brain stem to the first lumbar vertebra. */
export function spinalCord(disks: readonly Mesh[]): Mesh {
  const canal = disks.map(({ points }) => {
    const depths = points.filter((_, index) => index % 3 === 2);
    const heights = points.filter((_, index) => index % 3 === 1);
    return [heights.reduce((sum, value) => sum + value, 0) / heights.length,
      Math.min(...depths) - 9.5 * SCALE] as const;
  }).sort(([a], [b]) => b - a).filter(([height]) => height > place(0, 0, 1030)[1]);
  const [, top, stem] = place(0, -58, 1468);
  const line = [[top, stem] as const, ...canal];
  const turns = 14;
  const steps = 160;
  const points: number[] = [];
  const faces: number[] = [];
  for (let step = 0; step <= steps; step += 1) {
    const height = line[0]![0] + (line.at(-1)![0] - line[0]![0]) * (step / steps);
    const next = Math.max(1, line.findIndex(([own]) => own <= height));
    const [[ha, za], [hb, zb]] = [line[next - 1]!, line[next]!];
    const depth = za + (zb - za) * ease(0, 1, (height - ha) / (hb - ha || 1));
    const wide = (5.4 - 3.8 * ease(0.93, 1, step / steps)) * SCALE;
    for (let turn = 0; turn < turns; turn += 1) {
      const angle = (turn / turns) * Math.PI * 2;
      points.push(Math.cos(angle) * wide * 1.15, height, depth + Math.sin(angle) * wide * 0.85);
      if (step < steps) {
        const [a, b] = [step * turns + turn, step * turns + ((turn + 1) % turns)];
        faces.push(a, b, b + turns, a, b + turns, a + turns);
      }
    }
  }
  return { points: Float32Array.from(points), faces: Uint32Array.from(faces) };
}
