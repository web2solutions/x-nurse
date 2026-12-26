import type { Mesh } from './mesh.ts';

type Points = ArrayLike<number>;
const NONE = -1;

/** A closed surface around one value of a field on a grid (surface nets). */
export function surfaceOf(
  field: Float32Array,
  size: readonly [number, number, number],
  low: readonly [number, number, number],
  cell: number,
): Mesh {
  const [sx, sy, sz] = size;
  const at = (x: number, y: number, z: number) => x + sx * (y + sy * z);
  const own = new Int32Array(field.length).fill(NONE);
  const points: number[] = [];
  const faces: number[] = [];
  const corners = Array.from({ length: 8 }, (_, bit) => (
    [bit % 2, Math.floor(bit / 2) % 2, Math.floor(bit / 4)] as const));
  const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5],
    [2, 6], [3, 7]] as const;
  for (let z = 0; z < sz - 1; z += 1) {
    for (let y = 0; y < sy - 1; y += 1) {
      for (let x = 0; x < sx - 1; x += 1) {
        const values = corners.map(([dx, dy, dz]) => field[at(x + dx, y + dy, z + dz)]!);
        const inside = values.filter((value) => value < 0).length;
        if (inside > 0 && inside < 8) {
          const sum = [0, 0, 0];
          let crossed = 0;
          edges.forEach(([a, b]) => {
            if ((values[a]! < 0) === (values[b]! < 0)) return;
            const share = values[a]! / (values[a]! - values[b]!);
            [0, 1, 2].forEach((axis) => {
              sum[axis]! += corners[a]![axis]! + share * (corners[b]![axis]! - corners[a]![axis]!);
            });
            crossed += 1;
          });
          own[at(x, y, z)] = points.length / 3;
          [x, y, z].forEach((value, axis) => {
            points.push(low[axis]! + (value + sum[axis]! / crossed) * cell);
          });
        }
      }
    }
  }
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    const four = [a, b, c, d].map((index) => own[index]!);
    if (four.includes(NONE)) return;
    const [p, q, r, s] = flip ? four.reverse() : four;
    faces.push(p!, q!, r!, p!, r!, s!);
  };
  for (let z = 1; z < sz - 1; z += 1) {
    for (let y = 1; y < sy - 1; y += 1) {
      for (let x = 1; x < sx - 1; x += 1) {
        const here = field[at(x, y, z)]! < 0;
        if (here !== field[at(x + 1, y, z)]! < 0) {
          quad(
            at(x, y - 1, z - 1),
            at(x, y, z - 1),
            at(x, y, z),
            at(x, y - 1, z),
            !here,
          );
        }
        if (here !== field[at(x, y + 1, z)]! < 0) {
          quad(
            at(x - 1, y, z - 1),
            at(x - 1, y, z),
            at(x, y, z),
            at(x, y, z - 1),
            !here,
          );
        }
        if (here !== field[at(x, y, z + 1)]! < 0) {
          quad(
            at(x - 1, y - 1, z),
            at(x, y - 1, z),
            at(x, y, z),
            at(x - 1, y, z),
            !here,
          );
        }
      }
    }
  }
  return { points: Float32Array.from(points), faces: Uint32Array.from(faces) };
}

/** The distance from every grid point to the nearest marked one, by repeated passes. */
function spread(marks: Float32Array, [sx, sy, sz]: readonly [number, number, number]): void {
  const at = (x: number, y: number, z: number) => x + sx * (y + sy * z);
  const near = [-1, 0, 1]
    .flatMap((z) => [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((x) => [x, y, z] as const)))
    .filter(([x, y, z]) => z < 0 || (z === 0 && (y < 0 || (y === 0 && x < 0))))
    .map(([x, y, z]) => [x, y, z, Math.hypot(x, y, z)] as const);
  [1, -1].forEach((way) => {
    for (let step = 0; step < sz * sy * sx; step += 1) {
      const index = way === 1 ? step : sz * sy * sx - 1 - step;
      const x = index % sx;
      const y = Math.floor(index / sx) % sy;
      const z = Math.floor(index / (sx * sy));
      let best = marks[index]!;
      near.forEach(([dx, dy, dz, far]) => {
        const [nx, ny, nz] = [x + dx * way, y + dy * way, z + dz * way];
        if (nx < 0 || ny < 0 || nz < 0 || nx >= sx || ny >= sy || nz >= sz) return;
        best = Math.min(best, marks[at(nx, ny, nz)]! + far);
      });
      marks.fill(best, index, index + 1);
    }
  });
}

/** The mean of a cell, counted twice, and its neighbors. */
const eased = (field: Float32Array, index: number, steps: readonly number[]): number => {
  let sum = field[index]! * 2;
  let count = 2;
  steps.forEach((by) => {
    const value = field[index + by];
    if (value !== undefined) { sum += value; count += 1; }
  });
  return sum / count;
};

/**
 * The surfaces of an organ the atlas has only the vessels of. Each list of points is one lobe: the
 * space within `reach` of the points, closed over the gaps between them, and split between the
 * lobes where they meet. `past` says how far a place is outside the room the organ has.
 */
export function hullsOf(
  lobes: readonly Points[],
  { reach, back, cell }: { reach: number; back: number; cell: number },
  past: (x: number, y: number, z: number) => number,
): Mesh[] {
  const low = [Infinity, Infinity, Infinity] as [number, number, number];
  const high = [-Infinity, -Infinity, -Infinity] as [number, number, number];
  lobes.forEach((points) => {
    for (let index = 0; index < points.length; index += 1) {
      low[index % 3] = Math.min(low[index % 3]!, points[index]!);
      high[index % 3] = Math.max(high[index % 3]!, points[index]!);
    }
  });
  const edge = reach + cell * 3;
  const start = low.map((value) => value - edge) as [number, number, number];
  const size = high
    .map((value, axis) => Math.ceil((value + edge - start[axis]!) / cell) + 1) as [number, number,
    number];
  const total = size[0] * size[1] * size[2];
  const far = lobes.map((points) => {
    const marks = new Float32Array(total).fill(1e6);
    for (let at = 0; at < points.length; at += 3) {
      const [x, y, z] = [0, 1, 2]
        .map((axis) => Math.round((points[at + axis]! - start[axis]!) / cell));
      marks[x! + size[0] * (y! + size[1] * z!)] = 0;
    }
    spread(marks, size);
    return marks;
  });
  // Out by `reach` around all of them, then back in, so hollows between the vessels close.
  const outside = new Float32Array(total);
  const room = new Float32Array(total);
  for (let index = 0; index < total; index += 1) {
    outside[index] = Math.min(...far.map((marks) => marks[index]!)) * cell > reach ? 0 : 1e6;
    room[index] = past(
      start[0] + (index % size[0]) * cell,
      start[1] + (Math.floor(index / size[0]) % size[1]) * cell,
      start[2] + Math.floor(index / (size[0] * size[1])) * cell,
    );
  }
  spread(outside, size);
  const steps = [1, size[0], size[0] * size[1]].flatMap((step) => [step, -step]);
  return far.map((marks, own) => {
    let field = new Float32Array(total);
    for (let index = 0; index < total; index += 1) {
      const other = Math.min(1e6, ...far.filter((_, lobe) => lobe !== own)
        .map((values) => values[index]!));
      field[index] = Math.max(
        back - outside[index]! * cell,
        room[index]!,
        ((marks[index]! - other) * cell) / 2 + cell * 0.3,
      );
    }
    for (let pass = 0; pass < 5; pass += 1) {
      const next = new Float32Array(field);
      for (let index = 0; index < total; index += 1) {
        next[index] = eased(field, index, steps);
      }
      field = next;
    }
    return surfaceOf(field, size, start, cell);
  });
}

/** The room of one lung: inside the chest wall, seen from its own axis, over the diaphragm. */
export function chestRoom(
  wall: readonly Points[],
  floor: readonly Points[],
  axis: readonly [number, number],
  gap: number,
  top: number,
): (x: number, y: number, z: number) => number {
  const TURNS = 120;
  const ROW = 0.012;
  const ROWS = 100;
  const LOW = 0.2;
  let near = new Float32Array(TURNS * ROWS).fill(1);
  const turnOf = (x: number, z: number) => {
    const share = Math.atan2(x - axis[0], z - axis[1]) / (Math.PI * 2);
    return (share * TURNS + TURNS) % TURNS;
  };
  wall.forEach((points) => {
    for (let at = 0; at < points.length; at += 3) {
      const row = Math.floor((points[at + 1]! - LOW) / ROW);
      if (row >= 0 && row < ROWS) {
        const index = row * TURNS + (Math.round(turnOf(points[at]!, points[at + 2]!)) % TURNS);
        near[index] = Math.min(
          near[index]!,
          Math.hypot(points[at]! - axis[0], points[at + 2]! - axis[1]),
        );
      }
    }
  });
  const pass = (pick: (own: number, around: number[]) => number) => {
    const next = new Float32Array(near);
    for (let row = 1; row < ROWS - 1; row += 1) {
      for (let turn = 0; turn < TURNS; turn += 1) {
        const at = row * TURNS + turn;
        next[at] = pick(near[at]!, [
          near[row * TURNS + ((turn + 1) % TURNS)]!,
          near[row * TURNS + ((turn + TURNS - 1) % TURNS)]!, near[at + TURNS]!, near[at - TURNS]!,
        ]);
      }
    }
    near = next;
  };
  // A place no part covers takes the reach of its neighbors.
  for (let index = 0; index < 30; index += 1) {
    pass((own, around) => {
      const known = around.filter((value) => value < 1);
      return own < 1 || known.length === 0 ? own : known
        .reduce((sum, value) => sum + value, 0) / known.length;
    });
  }
  for (let index = 0; index < 4; index += 1) {
    pass((own, around) => (own * 2 + around.reduce((sum, value) => sum + value, 0)) / 6);
  }
  const TILE = 0.014;
  const domes = new Map<string, number>();
  floor.forEach((points) => {
    for (let at = 0; at < points.length; at += 3) {
      const key = `${Math.round(points[at]! / TILE)},${Math.round(points[at + 2]! / TILE)}`;
      domes.set(key, Math.max(domes.get(key) ?? -9, points[at + 1]!));
    }
  });
  return (x, y, z) => {
    const row = Math.max(0, Math.min(ROWS - 2, (y - LOW) / ROW));
    const turn = turnOf(x, z);
    const [r, t] = [Math.floor(row), Math.floor(turn)];
    const value = (dr: number, dt: number) => near[(r + dr) * TURNS + ((t + dt) % TURNS)]!;
    const [fr, ft] = [row - r, turn - t];
    const far = (value(0, 0) * (1 - ft) + value(0, 1) * ft) * (1 - fr)
      + (value(1, 0) * (1 - ft) + value(1, 1) * ft) * fr;
    const dome = domes.get(`${Math.round(x / TILE)},${Math.round(z / TILE)}`) ?? -9;
    // Over the first rib the lung closes as a dome, not as the hollow of the neck.
    const rise = (y - top) / 0.105;
    const tip = rise <= 0 ? -1
      : Math.hypot(
        x - axis[0] * 0.72,
        z - axis[1],
      ) - 0.085 * Math.sqrt(Math.max(0, 1 - rise * rise));
    return Math.max(Math.hypot(x - axis[0], z - axis[1]) - far + gap, dome + gap - y, tip);
  };
}
