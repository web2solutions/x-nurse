import * as THREE from 'three';
import type { EggShape } from '../../../plate-layout';
import { part, solid } from './figures';
import {
  matte, scatter, sculpt, wet, whole, type Build,
} from './food-parts';

/** The form of an egg, with its narrow end to the right. */
const ovoid = (x: number, y: number, z: number, grow: number): [number, number, number] => {
  const wide = grow * (1 - 0.16 * x);
  return [x * grow * 1.3, grow + y * wide, z * wide];
};

const shellEgg = (grow: number, color: string, spots: readonly string[] = []) => {
  const egg = new THREE.Group();
  egg.add(part(sculpt((x, y, z) => ovoid(x, y, z, grow), 72), matte(color, { roughness: 0.55 }, { rough: 0.004, grain: 20 })));
  if (spots.length > 0) {
    const marks = scatter(new THREE.SphereGeometry(1, 10, 8), matte('#fff'), 1, {
      count: 74, reach: 1, tones: spots,
    });
    const place = new THREE.Object3D();
    Array.from({ length: marks.count }, (_, index) => index).forEach((index) => {
      // Points spread evenly over a ball, moved to the form of the egg.
      const up = 1 - (2 * (index + 0.5)) / marks.count;
      const out = Math.sqrt(1 - up * up);
      const angle = index * 2.4;
      const [x, z] = [Math.cos(angle) * out, Math.sin(angle) * out];
      const large = grow * (0.05 + 0.09 * ((index * 0.618) % 1) ** 2);
      place.position.set(...ovoid(x, up, z, grow * 0.995));
      place.lookAt(x * 9, grow + up * 9, z * 9);
      place.scale.set(large * 1.3, large, grow * 0.022);
      place.updateMatrix();
      marks.setMatrixAt(index, place.matrix);
    });
    egg.add(marks);
  }
  return egg;
};

const white = () => wet('#fffaf0', { rough: 0.004, grain: 5 });

/** Half of a boiled egg, its cut side up. Without a yolk, the hollow it left. */
const boiledHalf = (grow: number, yolk: string | null) => {
  const half = new THREE.Group();
  half.add(part(sculpt((x, y, z) => {
    const [a, b, c] = ovoid(x, Math.min(0, y), z, grow);
    const out = Math.hypot(x + 0.12, z);
    const hollow = yolk === null && y >= 0 ? grow * 0.5 * Math.max(0, 1 - (out / 0.62) ** 2) ** 0.6 : 0;
    return [a, b - hollow, c];
  }, 96), white()));
  if (yolk !== null) {
    half.add(part(
      sculpt((x, y, z) => [grow * (-0.14 + x * 0.66), grow * (0.99 + y * 0.07), z * grow * 0.6], 48),
      matte(yolk, {}, { rough: 0.012, grain: 22 }),
    ));
  }
  half.rotation.set(0.32, 0, 0);
  const holder = new THREE.Group();
  holder.add(half);
  return holder;
};

const set = (pieces: () => [THREE.Object3D, number, number, number][]): Build => (size) => [whole(
  Math.min(1.25, size),
  0,
  ...pieces().map(([piece, x, z, turn]) => {
    piece.position.set(x, 0, z);
    piece.rotation.y = turn;
    return piece;
  }),
)];

const eggs: Record<EggShape, Build> = {
  // Only the white: the halves with the yolk taken out.
  eggWhite: set(() => [
    [boiledHalf(0.27, null), -0.4, -0.16, 0.5],
    [boiledHalf(0.27, null), 0.36, -0.2, -0.4],
    [boiledHalf(0.27, null), 0, 0.36, 0.1],
  ]),
  // Only the yolks, whole and glossy, with the light of the kitchen on them.
  yolk: set(() => ([[-0.4, -0.1, '#f7a21b'], [0.3, -0.24, '#f29213'], [0.08, 0.36, '#f9ab26']] as const).map(([x, z, color]) => [
    part(sculpt((a, b, c) => [a * 0.29, 0.17 + b * (b > 0 ? 0.19 : 0.15), c * 0.29], 56), solid(color, {
      roughness: 0.12, metalness: 0, clearcoat: 1,
    })), x, z, 0,
  ])),
  // Small and speckled, and one of them open.
  quailEgg: set(() => [
    [shellEgg(0.16, '#e9dcc0', ['#4b3324', '#6d4c33', '#2f2019']), -0.46, -0.14, 0.5],
    [shellEgg(0.16, '#e3d3b2', ['#4b3324', '#2f2019']), -0.02, -0.34, -0.5],
    [shellEgg(0.16, '#ece1c8', ['#5a3d29', '#3a281d']), 0.42, -0.12, 0.9],
    [boiledHalf(0.16, '#f3b63a'), -0.24, 0.3, 0.3],
    [boiledHalf(0.16, '#f3b63a'), 0.24, 0.34, -0.3],
  ]),
  // Larger than the egg of a hen, with a pale blue shell and a deep orange yolk.
  duckEgg: set(() => [
    [shellEgg(0.33, '#cfe0dc'), -0.36, -0.2, 0.45],
    [boiledHalf(0.33, '#ee7a14'), 0.36, 0.2, -0.3],
  ]),
};

export default eggs;
