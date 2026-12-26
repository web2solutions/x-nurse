import type { Organ } from './glb.ts';

/** Pixels for one unit of the flat drawing, which is 100 wide and 122 tall. */
const FINE = 5;
const WIDE = 100 * FINE;
const TALL = 122 * FINE;
/** From the scene to the flat drawing: the same numbers place the signals over the picture. */
const toFlat = (x: number, y: number): [number, number] => (
  [(50 + x * 37) * FINE, (61 - y * 37) * FINE]);

type Spot = [number, number];

/** Which training group shows at each pixel, with everything else in front of it left out. */
function shown(organs: readonly Organ[], groups: readonly string[], behind: boolean): Int8Array {
  const depth = new Float32Array(WIDE * TALL).fill(-Infinity);
  const own = new Int8Array(WIDE * TALL).fill(-1);
  const way = behind ? -1 : 1;
  organs.forEach(({ points, faces, extras }) => {
    const group = groups.indexOf(extras.group ?? '');
    for (let at = 0; at < faces.length; at += 3) {
      const [a, b, c] = [0, 1, 2].map((by) => {
        const corner = faces[at + by]! * 3;
        return [...toFlat(points[corner]! * way, points[corner + 1]!),
          points[corner + 2]! * way] as const;
      });
      const [ax, ay, az] = a!;
      const [bx, by, bz] = b!;
      const [cx, cy, cz] = c!;
      const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      if (Math.abs(area) > 1e-9) {
        for (let y = Math.max(0, Math.floor(Math.min(ay, by, cy))); y <= Math.min(
          TALL - 1,
          Math.ceil(Math.max(ay, by, cy)),
        ); y += 1) {
          for (let x = Math.max(0, Math.floor(Math.min(ax, bx, cx))); x <= Math.min(
            WIDE - 1,
            Math.ceil(Math.max(ax, bx, cx)),
          ); x += 1) {
            const u = ((x - ax) * (cy - ay) - (y - ay) * (cx - ax)) / area;
            const v = ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / area;
            if (u >= -0.02 && v >= -0.02 && u + v <= 1.02) {
              const far = az + u * (bz - az) + v * (cz - az);
              const index = y * WIDE + x;
              if (far > depth[index]!) { depth[index] = far; own[index] = group; }
            }
          }
        }
      }
    }
  });
  return own;
}

/** Rounds a mask off, so its outline has no steps and no crumbs. */
function softened(mask: Float32Array): Float32Array {
  let own = mask;
  for (let pass = 0; pass < 4; pass += 1) {
    const next = new Float32Array(own.length);
    for (let y = 1; y < TALL - 1; y += 1) {
      for (let x = 1; x < WIDE - 1; x += 1) {
        const at = y * WIDE + x;
        next[at] = (own[at]! * 4
          + (own[at - 1]! + own[at + 1]! + own[at - WIDE]! + own[at + WIDE]!) * 2
          + own[at - WIDE - 1]! + own[at - WIDE + 1]! + own[at + WIDE - 1]!
            + own[at + WIDE + 1]!) / 16;
      }
    }
    own = next;
  }
  return own;
}

/** The closed lines around the filled part of a mask. */
function loopsOf(mask: Float32Array): Spot[][] {
  const next = new Map<string, Spot>();
  const key = ([x, y]: Spot) => `${x},${y}`;
  const full = (x: number, y: number) => x >= 0 && y >= 0 && x < WIDE && y < TALL
    && mask[y * WIDE + x]! > 0.5;
  const ends: Spot[] = [];
  const add = (from: Spot, to: Spot) => { next.set(`${key(from)}>${next.has(`${key(from)}>`) ? 1 : ''}`, to); ends.push(from); };
  for (let y = 0; y < TALL; y += 1) {
    for (let x = 0; x < WIDE; x += 1) {
      if (full(x, y)) {
        if (!full(x, y - 1)) add([x, y], [x + 1, y]);
        if (!full(x + 1, y)) add([x + 1, y], [x + 1, y + 1]);
        if (!full(x, y + 1)) add([x + 1, y + 1], [x, y + 1]);
        if (!full(x - 1, y)) add([x, y + 1], [x, y]);
      }
    }
  }
  const take = (from: Spot): Spot | undefined => {
    const found = [`${key(from)}>1`, `${key(from)}>`].find((name) => next.has(name));
    if (!found) return undefined;
    const to = next.get(found);
    next.delete(found);
    return to;
  };
  return ends.flatMap((start) => {
    const line: Spot[] = [];
    let at = take(start);
    while (at) {
      line.push(at);
      at = take(at);
    }
    return line.length > 8 ? [line] : [];
  });
}

const areaOf = (line: readonly Spot[]): number => Math.abs(line.reduce((sum, [x, y], index) => {
  const [px, py] = line.at(index - 1)!;
  return sum + px * y - x * py;
}, 0) / 2);

/** Drops the points a straight line can stand for (Douglas and Peucker). */
function thinned(line: readonly Spot[], most: number): Spot[] {
  if (line.length < 3) return [...line];
  const [first, last] = [line[0]!, line.at(-1)!];
  const long = Math.hypot(last[0] - first[0], last[1] - first[1]);
  let far = 0;
  let split = 0;
  line.forEach(([x, y], index) => {
    const cross = (last[0] - first[0]) * (first[1] - y) - (first[0] - x) * (last[1] - first[1]);
    const away = long === 0 ? Math.hypot(x - first[0], y - first[1]) : Math.abs(cross) / long;
    if (away > far) { far = away; split = index; }
  });
  if (far <= most) return [first, last];
  return [...thinned(line.slice(0, split + 1), most).slice(0, -1),
    ...thinned(line.slice(split), most)];
}

/** One SVG path a training group, for each side it shows on. */
export default function outlines(
  organs: readonly Organ[],
  groups: readonly string[],
): Record<'front' | 'back', Record<string, string>> {
  const side = (behind: boolean) => {
    const own = shown(organs, groups, behind);
    return Object.fromEntries(groups.flatMap((group, index) => {
      const mask = softened(Float32Array.from(own, (value) => (value === index ? 1 : 0)));
      const path = loopsOf(mask).filter((line) => areaOf(line) > 7 * FINE * FINE).map((line) => {
        const [first, ...rest] = thinned(line, 1.1)
          .map(([x, y]) => `${(x / FINE).toFixed(1)} ${(y / FINE).toFixed(1)}`);
        return `M${first}L${rest.join(' ')}Z`;
      }).join('');
      return path ? [[group, path]] : [];
    }));
  };
  return { front: side(false), back: side(true) };
}
