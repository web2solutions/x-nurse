import * as THREE from 'three';
import { spots, type OrganShape } from '../../../plate-layout';
import { lathe, part } from './figures';
import {
  bump, matte, scatter, sculpt, seared, several, tube, wet, whole, type Build, type Point,
} from './food-parts';

const nailSkin = () => matte('#5a4434', { roughness: 0.35, clearcoat: 0.5 });

/** Two dark lobes: a wide one that thins to a side, and a small one beside the cleft. */
const liver: Build = (size) => [whole(
  size,
  0.2,
  part(sculpt((x, y, z) => {
    const thin = 1 - 0.32 * (x + 1);
    const cleft = 1 - 0.34 * bump(x - 0.28, 0.12) * Math.max(0, z);
    return [x * 1.02, 0.16 + y * 0.24 * thin + 0.05 * bump(x + 0.45, 0.5), z * 0.66 * thin * cleft + x * 0.12];
  }, 96), seared('#6b4430', 0.6)),
  part(sculpt((x, y, z) => [
    0.42 + x * 0.34, 0.2 + y * 0.17 * (1 - 0.3 * x), 0.3 + z * 0.26,
  ]), seared('#744c37', 0.6)),
)];

const heartBody = (tone: string) => {
  const group = new THREE.Group();
  const vessel = (at: Point, turn: Point, radius: number, color: string) => part(
    lathe([[radius * 0.62, 0], [radius, 0], [radius, 0.3], [radius * 0.62, 0.3], [radius * 0.62, 0]], 28),
    matte(color, { side: THREE.DoubleSide }),
    { at, turn },
  );
  // The point of the heart looks to the right, and the vessels leave on the left.
  const surface = (x: number, y: number, z: number): Point => {
    const wide = 0.54 * Math.sqrt(Math.max(0, 1 - ((x + 0.25) / 1.25) ** 2)) * (1 - 0.18 * x);
    const round = Math.hypot(y, z) || 1;
    return [x * 0.84, 0.46 + (y / round) * wide * 0.84, (z / round) * wide];
  };
  // The fat follows the surface, a little inside it, and wanders as it goes to the point.
  const line = (z: number, y: number): Point[] => Array.from({ length: 14 }, (_, index) => {
    const x = -0.62 + index * 0.1;
    const [a, b, c] = surface(x, y, z + x * 0.55 + Math.sin(index * 1.3) * 0.07);
    return [a, b - 0.012, c * 0.985];
  });
  const fat = matte('#d9bd86');
  group.add(
    part(sculpt(surface, 72), seared(tone, 0.6)),
    part(sculpt((x, y, z) => [
      -0.62 + x * 0.2,
      0.46 + y * (0.43 + 0.03 * Math.sin(Math.atan2(y, z) * 7)),
      z * (0.5 + 0.03 * Math.sin(Math.atan2(y, z) * 7)),
    ]), fat),
    tube(line(0.5, 0.85), 0.03, fat),
    tube(line(-0.35, 0.95), 0.028, fat),
    vessel([-0.72, 0.6, 0.12], [0, 0, 1.25], 0.17, '#c08f74'),
    vessel([-0.72, 0.42, -0.22], [0.35, 0, 1.45], 0.13, '#a06a52'),
    vessel([-0.72, 0.32, 0.26], [-0.3, 0, 1.6], 0.1, '#a06a52'),
  );
  return group;
};

const heart: Build = (size) => [whole(size, 0.35, heartBody('#744a35'))];

/** Small hearts on a skewer, as they come from the grill. */
const hearts: Build = (size) => {
  const rows = Math.max(1, Math.min(3, Math.round(2 * size)));
  return Array.from({ length: rows }, (_, row) => {
    const skewer = whole(
      Math.min(1, size),
      0.22,
      part(new THREE.CylinderGeometry(0.018, 0.018, 2, 12), matte('#d8b27c'), { at: [0, 0.2, 0], turn: [0, 0, Math.PI / 2] }),
      ...Array.from({ length: 5 }, (_unused, index) => {
        const body = heartBody('#6b4430');
        body.scale.setScalar(0.32);
        body.position.set(-0.62 + index * 0.3, 0.05, 0);
        body.rotation.set(index * 1.1 * 0.25, Math.PI / 2 + (index % 2 ? 0.3 : -0.25), 0);
        return body;
      }),
    );
    skewer.position.z = (row - (rows - 1) / 2) * 0.5 * Math.min(1, size);
    return skewer;
  });
};

/** A whole kidney, and one cut open: a bean bent around its pale core. */
const kidney: Build = (size) => {
  const bean = (x: number, z: number, grow = 1): [number, number] => {
    const angle = x * 1.15;
    const radius = 0.42 + z * 0.27 * grow * (1 - 0.12 * Math.cos(x * 3));
    return [Math.sin(angle) * radius * 1.12, -Math.cos(angle) * radius + 0.3];
  };
  const body = (cut: boolean) => sculpt((x, y, z) => {
    const [a, b] = bean(x, -z);
    return [a, cut && y > 0 ? 0.19 + y * 0.015 : 0.2 + y * 0.2, b];
  }, 72);
  const core = Array.from({ length: 6 }, (_, index) => {
    const x = -0.72 + index * 0.29;
    const [a, b] = bean(x, -0.05);
    const lobe = part(new THREE.SphereGeometry(0.075, 18, 12), seared('#a86c55', 0.2), { at: [a, 0.2, b - 0.05] });
    lobe.scale.y = 0.3;
    return lobe;
  });
  const fat = part(sculpt((x, y, z) => {
    const [a, b] = bean(x * 0.7, -0.55 + z * 0.3);
    return [a, 0.2 + y * 0.035, b];
  }, 40), matte('#ecd6ac'));
  const placed = (x: number, z: number, turn: number, ...pieces: THREE.Object3D[]) => {
    const one = whole(size, turn, ...pieces);
    one.position.set(x * size, 0, z * size);
    return one;
  };
  return [
    placed(-0.46, -0.12, 0.25, part(body(false), seared('#6d4633', 0.6)), part(sculpt((x, y, z) => [
      x * 0.12, 0.2 + y * 0.1, 0.16 + z * 0.1,
    ], 24), matte('#ecd6ac'))),
    placed(0.46, 0.12, -0.2, part(body(true), seared('#7d4a37', 0.35)), ...core, fat),
  ];
};

/** Thick at the root, thin at the tip, with a groove along it and a rough back. */
const tongue: Build = (size) => {
  const height = (x: number) => 0.3 - 0.12 * x + 0.1 * bump(x + 0.5, 0.4);
  const width = (x: number) => 0.42 - 0.1 * x;
  const rough = scatter(new THREE.SphereGeometry(0.018, 6, 5), matte('#fff'), 1, {
    count: 170, reach: 1, tones: ['#d9b5a0', '#caa28c'],
  });
  const place = new THREE.Matrix4();
  spots(170, 1).forEach(({ x, z }, index) => {
    const top = Math.sqrt(Math.max(0, 1 - x * x - z * z));
    const [a, b, c] = [x * 0.98, 0.04 + height(x) * (0.5 + top * 0.98) - 0.07 * bump(z, 0.14), z * width(x)];
    rough.setMatrixAt(index, place.makeTranslation(a, b, c));
  });
  return [whole(
    size,
    0.3,
    part(sculpt((x, y, z) => [
      x,
      0.04 + height(x) * (0.5 + y * (y > 0 ? 1 : 0.5)) - (y > 0 ? 0.07 * bump(z, 0.14) : 0),
      z * width(x),
    ], 80), wet('#b98a76', { rough: 0.02, sear: 0.35 })),
    rough,
    // The cut root.
    part(sculpt((x, y, z) => [-0.86 + x * 0.17, 0.2 + y * 0.2, z * 0.36]), seared('#8b5140', 0.4)),
  )];
};

/** The honeycomb of the stomach: ridges in cells over a folded sheet. */
const tripe: Build = (size) => {
  const fold = (x: number, z: number) => 0.2 + 0.13 * Math.sin(x * 4.2 + z * 1.4) + 0.05 * Math.cos(z * 5);
  const sheet = new THREE.PlaneGeometry(1.8, 1.2, 60, 40).rotateX(-Math.PI / 2);
  const place = sheet.getAttribute('position');
  const edge = (x: number, z: number) => 1 - 0.1 * bump(Math.abs(z) - 0.6, 0.3) * (1 + Math.sin(x * 9));
  Array.from({ length: place.count }, (_, index) => index).forEach((index) => {
    const [x, z] = [place.getX(index), place.getZ(index)];
    place.setXYZ(index, x * edge(z, x), fold(x, z), z * edge(x, z));
  });
  sheet.computeVertexNormals();
  const cells = Array.from({ length: 14 * 11 }, (_, index) => {
    const row = Math.floor(index / 14);
    return [-0.8 + (index % 14) * 0.12 + (row % 2) * 0.06, -0.52 + row * 0.104] as const;
  });
  const comb = new THREE.InstancedMesh(
    new THREE.TorusGeometry(0.062, 0.017, 5, 6).rotateX(Math.PI / 2).rotateY(Math.PI / 6),
    wet('#e6cf9c'),
    cells.length,
  );
  const holder = new THREE.Object3D();
  const up = new THREE.Vector3(0, 1, 0);
  cells.forEach(([x, z], index) => {
    const step = 0.02;
    const slope = new THREE.Vector3(
      fold(x - step, z) - fold(x + step, z),
      step * 2,
      fold(x, z - step) - fold(x, z + step),
    ).normalize();
    holder.position.set(x * edge(z, x), fold(x, z) + 0.012, z * edge(x, z));
    holder.quaternion.setFromUnitVectors(up, slope);
    holder.updateMatrix();
    comb.setMatrixAt(index, holder.matrix);
  });
  return [whole(size, 0.25, part(sheet, matte('#c9a56b', { side: THREE.DoubleSide })), comb)];
};

/** Two halves with their folds, and the cleft between them. */
const brain: Build = (size) => [whole(size, 0.5, ...[-1, 1].map((side) => part(
  sculpt((x, y, z) => {
    const waves = Math.sin(x * 9 + Math.sin(z * 7 + side) * 2.1) + Math.sin(y * 10 + Math.sin(x * 6) * 2.3);
    const grow = 1 + 0.07 * (1 - Math.abs(waves)) - 0.02;
    const flat = z * side < 0 ? 0.35 : 1;
    return [x * 0.72 * grow, 0.36 + y * 0.38 * grow, side * 0.05 + z * 0.4 * grow * flat + side * 0.1];
  }, 150),
  seared('#dcb68c', 0.55),
)))];

/** Two dark muscles joined by a pale tendon. */
const gizzard = several(4, 0.55, () => {
  const group = new THREE.Group();
  group.add(
    ...[-1, 1].map((side) => part(sculpt((x, y, z) => [
      side * 0.17 + x * 0.22, 0.2 + y * 0.2, z * 0.31,
    ], 40), seared('#6b4538', 0.5))),
    part(sculpt((x, y, z) => [x * 0.17, 0.22 + y * 0.215, z * 0.24], 40), matte('#c3a48c', { clearcoat: 0.5, roughness: 0.4 })),
    part(sculpt((x, y, z) => [x * 0.05, 0.2 + y * 0.07, 0.27 + z * 0.12], 24), matte('#e8c8b4')),
  );
  return group;
});

/** Two light, spongy lobes under the ringed windpipe. */
const lung: Build = (size) => {
  const pipe = matte('#d9bd9c');
  return [whole(
    size,
    0.15,
    ...[-1, 1].map((side) => part(sculpt((x, y, z) => {
      const long = (z + 1) / 2;
      const sponge = 0.012 * Math.sin(x * 23) * Math.sin(z * 21) * Math.sin(y * 19);
      return [
        side * 0.42 + x * (0.2 + 0.2 * long) - side * 0.05 * long,
        0.19 + y * (0.17 + 0.06 * long) + sponge,
        0.12 + z * 0.62,
      ];
    }, 96), matte('#b98b78', { roughness: 0.75 }, { rough: 0.03, grain: 14, sear: 0.3 }))),
    tube([[0, 0.24, -0.92], [0, 0.26, -0.5], [0, 0.24, -0.1]], 0.085, pipe),
    ...Array.from({ length: 7 }, (_, index) => part(
      new THREE.TorusGeometry(0.09, 0.018, 8, 24),
      pipe,
      { at: [0, 0.245, -0.88 + index * 0.1] },
    )),
    ...[-1, 1].map((side) => tube([[0, 0.24, -0.14], [side * 0.14, 0.25, 0], [side * 0.32, 0.22, 0.1]], 0.06, pipe)),
  )];
};

/** Long, flat, and dark, with a line of fat along it. */
const spleen: Build = (size) => [whole(
  size,
  0.35,
  part(sculpt((x, y, z) => [
    x * 1.02, 0.12 + y * 0.12 + 0.06 * x * x, z * (0.34 - 0.07 * x) + 0.16 * x * x - 0.08,
  ], 72), seared('#553640', 0.5)),
  tube(Array.from({ length: 12 }, (_, index) => {
    const x = -0.8 + index * 0.145;
    return [x, 0.222 + 0.06 * x * x, 0.16 * x * x - 0.07 + Math.sin(index * 1.7) * 0.015];
  }), 0.028, matte('#d9bd86')),
)];

/** Pale glands in lobes, close together. */
const sweetbread: Build = (size) => {
  const lobes = scatter(new THREE.SphereGeometry(0.2, 24, 16).scale(1.15, 0.8, 0.95), seared('#fff', 0.75), 1, {
    count: 26, reach: 0.6, tones: ['#dfb27a', '#d3a268', '#e8c18d'], heap: 0.2, lift: 0.14, lean: 0.5,
  });
  lobes.scale.set(1.35, 1, 0.8);
  return [whole(size, 0.3, lobes)];
};

/** A wide pointed ear, hollow to the front. */
const ear: Build = (size) => {
  const shell = (grow: number, sink: number, color: string) => part(sculpt((x, y, z) => {
    const point = (x + 1) / 2;
    const wide = 0.62 * grow * Math.sqrt(Math.max(0, 1 - point ** 2.6))
      * Math.min(1, 0.35 + Math.sqrt(point * 2));
    const round = Math.abs(z) < 1e-6 ? 0 : z / Math.sqrt(Math.max(1e-6, 1 - x * x));
    return [
      -0.75 + point * 1.7 * grow + (1 - grow) * 0.5,
      0.1 + sink + y * 0.045 + 0.3 * (round * grow) ** 2 * (1 - 0.6 * point) + 0.16 * point,
      round * wide,
    ];
  }, 80), wet(color, { rough: 0.02, sear: 0.5 }));
  return [whole(size, 0.35, shell(1, 0, '#cf9a6c'), shell(0.8, 0.045, '#b97c55'))];
};

/** The foot of a pig: the leg, two hooves in front, and two small ones behind. */
const trotter: Build = (size) => {
  const hoof = (at: Point, grow: number) => {
    const nail = part(sculpt((x, y, z) => [x * 0.24, y * 0.15 * (1 - 0.35 * x), z * 0.12]), nailSkin(), { at });
    nail.scale.setScalar(grow);
    return nail;
  };
  return [whole(
    size,
    0.35,
    part(sculpt((x, y, z) => {
      const thick = 0.29 - 0.07 * bump(x - 0.1, 0.35) + 0.02 * Math.sin(x * 9);
      return [x * 0.75 - 0.2, 0.28 + y * thick, z * thick];
    }, 72), wet('#cf9468', { rough: 0.02, sear: 0.55 })),
    ...[-1, 1].map((side) => part(sculpt((x, y, z) => [
      0.52 + x * 0.26, 0.2 + y * 0.16, side * 0.14 + z * 0.13,
    ]), wet('#c98d62', { rough: 0.02, sear: 0.55 }))),
    hoof([0.8, 0.17, 0.15], 1),
    hoof([0.8, 0.17, -0.15], 1),
    hoof([0.3, 0.12, 0.3], 0.55),
    hoof([0.3, 0.12, -0.3], 0.55),
    // The cut end of the leg, with its bone.
    part(new THREE.CylinderGeometry(0.17, 0.17, 0.05, 32), matte('#8f5a45'), { at: [-0.93, 0.28, 0], turn: [0, 0, Math.PI / 2] }),
    part(new THREE.CylinderGeometry(0.075, 0.075, 0.07, 24), matte('#fbf1de'), { at: [-0.94, 0.28, 0], turn: [0, 0, Math.PI / 2] }),
  )];
};

/** The foot of a hen: a scaled leg, three toes in front, one behind, and the claws. */
const birdFoot = several(2, 0.5, () => {
  const group = new THREE.Group();
  const skin = wet('#cf8f3c', { rough: 0.02, sear: 0.45 });
  const toe = (angle: number, long: number) => {
    const [x, z] = [Math.cos(angle), Math.sin(angle)];
    const at = (out: number, y: number): Point => [x * out * long, y, z * out * long];
    group.add(
      tube([at(0, 0.12), at(0.35, 0.17), at(0.7, 0.1), at(1, 0.07)], 0.062, skin),
      ...[0.35, 0.7].map((out) => part(new THREE.SphereGeometry(0.078, 16, 12), skin, { at: at(out, out < 0.5 ? 0.165 : 0.1) })),
      part(new THREE.ConeGeometry(0.045, 0.17, 14), nailSkin(), { at: at(1.12, 0.06), turn: [0, -angle, -Math.PI / 2] }),
    );
  };
  [-0.6, 0, 0.6].forEach((angle) => toe(angle, 0.6));
  toe(Math.PI * 0.78, 0.26);
  group.add(
    tube([[0, 0.12, 0], [-0.28, 0.16, 0], [-0.7, 0.13, 0]], 0.09, skin),
    ...Array.from({ length: 7 }, (_, index) => part(
      new THREE.TorusGeometry(0.09, 0.012, 6, 20),
      matte('#b67a2e'),
      { at: [-0.12 - index * 0.08, 0.145, 0], turn: [0, Math.PI / 2, 0] },
    )),
  );
  return group;
});

const bone = () => matte('#efe0c2');

/** Places for one, two, or three long pieces, one in front of the other. */
const sideBySide = (size: number) => {
  const count = Math.max(1, Math.min(3, Math.round(2 * size * size)));
  return Array.from({ length: count }, (_, index) => {
    const at = index - (count - 1) / 2;
    return { x: at * 0.16 * size, z: at * 0.6 * Math.min(1.1, size) };
  });
};

/** Roasted legs: the meat at one end, the bone out at the other. */
const drumstick: Build = (size) => sideBySide(size).map(({ x, z }, index) => {
  const leg = whole(
    Math.min(1.1, size) * 0.9,
    index % 2 ? 0.55 : 0.2,
    part(sculpt((a, b, c) => {
      const thick = 0.13 + 0.19 * bump(a + 0.45, 0.62);
      return [a * 0.62 - 0.1, 0.3 + b * thick, c * thick * 1.1];
    }, 72), seared('#b97836', 0.8)),
    part(new THREE.CylinderGeometry(0.05, 0.05, 0.34, 16), bone(), { at: [0.62, 0.29, 0], turn: [0, 0, Math.PI / 2] }),
    ...[-1, 1].map((side) => part(new THREE.SphereGeometry(0.07, 16, 12), bone(), { at: [0.79, 0.29, side * 0.045] })),
  );
  leg.position.set(x, 0, z);
  return leg;
});

/** Roasted wings: two joints in a V, and the tip. */
const wing: Build = (size) => sideBySide(size).map(({ x, z }, index) => {
  const skin = seared('#bd7c38', 0.8);
  const joint = (from: [number, number], to: [number, number], thick: number) => {
    const long = Math.hypot(to[0] - from[0], to[1] - from[1]) / 2;
    return part(
      sculpt((a, b, c) => [a * (long + thick * 0.5), b * thick * (1.1 - 0.2 * a), c * thick * (1.2 - 0.25 * a)], 48),
      skin,
      {
        at: [(from[0] + to[0]) / 2, 0.19, (from[1] + to[1]) / 2],
        turn: [0, -Math.atan2(to[1] - from[1], to[0] - from[0]), 0],
      },
    );
  };
  const one = whole(
    Math.min(1.1, size),
    index % 2 ? 0.5 : -0.2,
    joint([-0.42, 0.2], [0, -0.2], 0.16),
    joint([0, -0.2], [0.42, 0.12], 0.13),
    joint([0.42, 0.12], [0.62, -0.02], 0.07),
  );
  one.position.set(x, 0, z);
  return one;
});

/** A rack of ribs from the grill, with the ends of its bones out. */
const ribs: Build = (size) => [whole(
  size,
  0.25,
  part(sculpt((x, y, z) => {
    const [a, c] = [Math.sign(x) * Math.abs(x) ** 0.7, Math.sign(z) * Math.abs(z) ** 0.7];
    return [a * 0.95, 0.2 + y * 0.15 + (y > 0 ? 0.045 * Math.cos(a * 17) : 0), c * 0.42];
  }, 110), seared('#7a4327', 0.75)),
  ...Array.from({ length: 6 }, (_, index) => part(
    new THREE.CapsuleGeometry(0.05, 0.98, 6, 14),
    bone(),
    { at: [-0.74 + index * 0.296, 0.19, 0.02], turn: [Math.PI / 2, 0, 0] },
  )),
)];

const organs: Record<OrganShape, Build> = {
  liver, heart, hearts, kidney, tongue, tripe, brain, gizzard, lung, spleen, sweetbread, ear, trotter, birdFoot, drumstick, wing, ribs,
};

export default organs;
