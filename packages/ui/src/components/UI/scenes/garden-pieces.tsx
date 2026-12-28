import * as THREE from 'three';
import { spots, type GardenShape } from '../../../plate-layout';
import { part, solid } from './figures';
import {
  bump, matte, scatter, sculpt, several, sweep, wet, whole, type Build, type Point,
} from './food-parts';

/** Long pieces side by side, as they come from the grill. */
const bundle = (count: number, gap: number, draw: (index: number) => THREE.Object3D): Build => (size) => {
  const many = Math.max(1, Math.round(count * Math.min(1.4, size)));
  return [whole(Math.min(1.15, size), 0.3, ...Array.from({ length: many }, (_, index) => {
    const piece = draw(index);
    piece.position.set(((index * 0.37) % 0.16) - 0.08, 0, (index - (many - 1) / 2) * gap);
    piece.rotation.y = Math.sin(index * 2.3) * 0.07;
    return piece;
  }))];
};

/** Spears with a pointed head of small scales. */
const asparagus = bundle(7, 0.145, () => {
  const spear = new THREE.Group();
  const head = Array.from({ length: 16 }, (_, index) => {
    const along = index / 16;
    const angle = index * 2.4;
    const reach = 0.048 * (1 - along * 0.8);
    const scale = part(sculpt((x, y, z) => [x * 0.055, y * 0.02, z * 0.026], 14), wet('#557f3a'), {
      at: [0.5 + along * 0.26, 0.075 + Math.sin(angle) * reach, Math.cos(angle) * reach],
      turn: [-angle, 0, 0.12],
    });
    return scale;
  });
  spear.add(
    part(sweep((t) => [-0.72 + t * 1.45, 0.075, 0], (t) => 0.055 * (1 - 0.7 * Math.max(0, t - 0.85) / 0.15) * Math.min(1, t * 60), [60, 14]), wet('#7fa650', {
      rough: 0.012, sear: 0.45, grain: 7,
    })),
    ...[-0.35, 0, 0.28].map((x, index) => part(
      sculpt((a, b, c) => [x + a * 0.05, 0.12 + b * 0.012, c * 0.026], 14),
      wet('#5b7f3c'),
      { turn: [index * 0.5 - 0.5, 0, 0] },
    )),
    ...head,
  );
  return spear;
});

/** Green pods with five edges, a cap, and a thin point. */
const okra = bundle(6, 0.2, () => {
  const pod = new THREE.Group();
  pod.add(
    part(sculpt((x, y, z) => {
      const thick = 0.095 * (1 - 0.35 * x) * (1 + 0.1 * Math.cos(Math.atan2(y, z) * 5));
      return [x * 0.46 + 0.05 * Math.max(0, x) ** 4, 0.1 + y * thick, z * thick + 0.05 * x * x];
    }, 72), wet('#6f9c3f', { rough: 0.012, sear: 0.35 })),
    part(new THREE.CylinderGeometry(0.035, 0.075, 0.1, 14), wet('#8aa85a'), { at: [-0.46, 0.1, 0.05], turn: [0, 0, Math.PI / 2] }),
  );
  return pod;
});

/** Small heads of tight leaves, brown where they touched the pan. */
const sprout = several(9, 0.56, () => {
  const head = new THREE.Group();
  head.add(
    part(sculpt((x, y, z) => {
      const fold = 1 + 0.045 * Math.abs(Math.sin(Math.atan2(z, x) * 3 + y * 4));
      return [x * 0.15 * fold, 0.14 + y * 0.14, z * 0.15 * fold];
    }, 60), wet('#8fb257', { rough: 0.015, sear: 0.6, grain: 7 })),
    part(new THREE.CylinderGeometry(0.045, 0.05, 0.05, 14), matte('#e6e2b8'), { at: [-0.13, 0.12, 0], turn: [0, 0, Math.PI / 2] }),
  );
  return head;
});

/** Ribbed stalks, hollow on the upper side. */
const celery = bundle(5, 0.22, () => part(sculpt((x, y, z) => {
  const ridge = 1 + 0.05 * Math.cos(Math.atan2(y, z) * 14);
  const hollow = y > 0 ? 0.35 - 0.9 * bump(z, 0.5) * 0.4 : 1;
  return [Math.sign(x) * Math.abs(x) ** 0.6 * 0.62, 0.09 + y * 0.09 * hollow * ridge, z * 0.105 * ridge];
}, 80), wet('#b3cf7c')));

const nut = (count: number, draw: () => THREE.Object3D) => several(count, 0.56, () => {
  const holder = new THREE.Group();
  holder.add(draw());
  return holder;
});

/** Pistachios in their open shell. */
const pistachio = nut(13, () => {
  const group = new THREE.Group();
  group.add(
    part(sculpt((x, y, z) => [x * 0.1, 0.075 + y * 0.055, z * 0.052], 24), matte('#8fae4a', {}, { rough: 0.02 })),
    ...[-1, 1].map((side) => part(sculpt((x, y, z) => [
      x * 0.12, 0.065 + y * 0.065, side * (0.022 + Math.max(0, z * side) * 0.055),
    ], 28), matte('#dcc49a'), { turn: [side * 0.22, 0, 0] })),
  );
  return group;
});

/** Halves with the folds of the kernel. */
const walnut = nut(9, () => part(sculpt((x, y, z) => {
  const folds = 1 + 0.13 * Math.sin(x * 9 + Math.sin(z * 8) * 2) + 0.05 * Math.sin(z * 14);
  const cleft = 1 - 0.45 * bump(z, 0.16);
  return [x * 0.17 * folds, 0.07 + y * 0.075 * folds * cleft, z * 0.13 * folds];
}, 60), matte('#b98549', {}, { rough: 0.02, sear: 0.35 })));

const peanut = nut(16, () => part(sculpt((x, y, z) => [
  x * 0.095, 0.06 + y * 0.055, z * 0.055,
], 24), matte('#d9ad6c', {}, { rough: 0.012, sear: 0.4 })));

/** Round buns of cassava and cheese, uneven and golden. */
const cheeseBread = several(5, 0.56, () => part(sculpt((x, y, z) => {
  const uneven = 1 + 0.04 * Math.sin(x * 7) + 0.04 * Math.sin(z * 6 + y * 5);
  return [x * 0.24 * uneven, 0.16 + y * (y > 0 ? 0.2 : 0.15) * uneven, z * 0.24 * uneven];
}, 64), matte('#e6b765', {}, { rough: 0.03, sear: 0.45, grain: 8 })));

/** The French roll of a Brazilian bakery: a golden crust, open along the top. */
const roll: Build = (size) => {
  const crust = part(sculpt((x, y, z) => {
    const wide = Math.sqrt(1 - 0.35 * x * x);
    const cut = y > 0 ? 0.09 * bump(z, 0.2) * (1 - x * x) : 0;
    return [x * 0.72, 0.22 + y * (y > 0 ? 0.24 : 0.2) * wide - cut, z * 0.33 * wide];
  }, 96), matte('#cf8f42', {}, { rough: 0.02, sear: 0.5, grain: 7 }));
  const crumb = part(sculpt((x, y, z) => [x * 0.5, 0.36 + y * 0.045, z * 0.06], 40), matte('#f3ddb0', {}, { rough: 0.04, grain: 16 }));
  return [whole(size, 0.4, crust, crumb)];
};

/** Thin round bread, folded over itself, with toasted spots. */
const flatbread: Build = (size) => [0, 1].map((index) => {
  const bread = part(sculpt((x, y, z) => {
    const fold = Math.max(0, x) ** 2 * 0.05;
    return [x * 0.66, 0.05 + y * 0.035 + 0.02 * Math.sin(x * 5 + z * 4) + fold, z * 0.62];
  }, 80), matte('#efdcb4', {}, { rough: 0.03, sear: 0.75, grain: 5 }));
  bread.position.set((index ? 0.16 : -0.12) * size, index * 0.08, (index ? 0.1 : -0.08) * size);
  bread.scale.setScalar(size);
  return bread;
});

/** Rings of pineapple with the core out, and lines to the middle. */
const pineapple = several(4, 0.6, () => part(sculpt((x, y, z) => {
  const angle = Math.atan2(z, x);
  const out = Math.min(1, Math.hypot(x, z));
  // The two poles of the sphere open into the hole of the ring.
  const reach = 0.1 + 0.26 * out;
  const line = 1 + 0.05 * Math.abs(Math.sin(angle * 9)) * out;
  return [Math.cos(angle) * reach * line, 0.07 + Math.sign(y) * Math.abs(y) ** 0.4 * 0.055, Math.sin(angle) * reach * line];
}, 90), wet('#f6cf45', { rough: 0.03, sear: 0.18, grain: 12 })));

/** Fresh figs, cut to show the red middle full of seeds. */
const fig = several(5, 0.56, () => {
  const half = new THREE.Group();
  half.add(
    part(sculpt((x, y, z) => [
      x * 0.21 + 0.09 * Math.max(0, x) ** 3, y > 0 ? 0.17 : 0.17 + y * 0.17, z * 0.19 * (1 - 0.3 * x),
    ], 48), wet('#5a3158')),
    part(sculpt((x, y, z) => [x * 0.185, 0.172 + y * 0.012, z * 0.165 * (1 - 0.3 * x)], 40), wet('#f0dcb8')),
    part(sculpt((x, y, z) => [-0.015 + x * 0.14, 0.182 + y * 0.014, z * 0.125 * (1 - 0.3 * x)], 40), wet('#b8394a', { rough: 0.03, grain: 20 })),
    scatter(new THREE.SphereGeometry(0.009, 6, 5), matte('#fff'), 1, {
      count: 34, reach: 0.105, tones: ['#f3d489', '#e6bd6c'], lift: 0.196, lean: 0,
    }),
  );
  half.rotation.x = 0.28;
  const holder = new THREE.Group();
  holder.add(half);
  return holder;
});

const oliveOf = (skin: string, stuffing: string) => several(12, 0.56, () => {
  const olive = new THREE.Group();
  olive.add(
    part(sculpt((x, y, z) => [x * 0.13, 0.1 + y * 0.095, z * 0.095], 32), solid(skin, { roughness: 0.22, metalness: 0, clearcoat: 0.9 })),
    part(new THREE.CylinderGeometry(0.032, 0.032, 0.02, 16), wet(stuffing), { at: [0.125, 0.1, 0], turn: [0, 0, Math.PI / 2] }),
  );
  return olive;
});

/** Burst grains: several soft lobes around a golden heart. */
const popcorn: Build = (size) => {
  const burst = () => sculpt((x, y, z) => {
    const lobe = 0.085 * (1 + 0.42 * Math.sin(x * 5 + 1) * Math.sin(y * 5) + 0.35 * Math.sin(z * 6 + x * 3));
    return [x * lobe, y * lobe, z * lobe];
  }, 26);
  return [
    scatter(burst(), matte('#fff', { roughness: 0.85, clearcoat: 0 }, { rough: 0.02 }), size, {
      count: 58, reach: 0.62, tones: ['#fdf6df', '#f8eac2', '#fffaf0'], heap: 0.32, lift: 0.08, lean: 2,
    }),
    scatter(new THREE.SphereGeometry(0.035, 10, 8), wet('#fff'), size, {
      count: 24, reach: 0.58, tones: ['#d9952f', '#e8b04c'], heap: 0.32, lift: 0.13,
    }),
  ];
};

/** A cube of gelatin in the glassy color of its fruit. */
const jelly: Build = (size) => spots(7 * size * size, 0.5 * size).map(({ x, z, turn }) => {
  const cube = part(sculpt((a, b, c) => {
    const square = (value: number): number => Math.sign(value) * Math.abs(value) ** 0.35;
    const point: Point = [square(a) * 0.15, 0.15 + square(b) * 0.14, square(c) * 0.15];
    return point;
  }, 36), solid('#d8233f', {
    roughness: 0.06, metalness: 0, clearcoat: 1, transparent: true, opacity: 0.8,
  }));
  cube.position.set(x, 0, z);
  cube.rotation.y = turn;
  return cube;
});

/** Slices with a red rind and a white middle. */
const radish = several(9, 0.56, () => {
  const slice = new THREE.Group();
  slice.add(
    part(new THREE.CylinderGeometry(0.17, 0.17, 0.045, 36), wet('#c9264d')),
    part(new THREE.CylinderGeometry(0.152, 0.152, 0.05, 36), wet('#fdf3f1')),
  );
  slice.position.y = 0.06;
  slice.rotation.set(0.22, 0, 0.18);
  const holder = new THREE.Group();
  holder.add(slice);
  return holder;
});

/** Wedges of guava: green outside, red inside, with the seeds in the middle. */
const guava = several(4, 0.56, () => {
  const half = new THREE.Group();
  half.add(
    part(sculpt((x, y, z) => [x * 0.25, y > 0 ? 0.2 : 0.2 + y * 0.2, z * 0.23], 48), wet('#b9c65a')),
    part(sculpt((x, y, z) => [x * 0.235, 0.2 + y * 0.012, z * 0.215], 40), wet('#f2828a')),
    part(sculpt((x, y, z) => [x * 0.15, 0.212 + y * 0.014, z * 0.135], 40), wet('#e2505f', { rough: 0.02, grain: 18 })),
    scatter(new THREE.SphereGeometry(0.015, 8, 6), matte('#fff'), 1, {
      count: 26, reach: 0.12, tones: ['#f3dfae', '#e6cd92'], lift: 0.226, lean: 0,
    }),
  );
  half.rotation.x = 0.28;
  const holder = new THREE.Group();
  holder.add(half);
  return holder;
});

const garden: Record<GardenShape, Build> = {
  asparagus,
  okra,
  sprout,
  celery,
  radish,
  pistachio,
  walnut,
  peanut,
  cheeseBread,
  roll,
  flatbread,
  pineapple,
  fig,
  guava,
  olive: oliveOf('#2a1b28', '#5b3f4c'),
  greenOlive: oliveOf('#8c9a3a', '#cf4a2c'),
  popcorn,
  jelly,
};

export default garden;
