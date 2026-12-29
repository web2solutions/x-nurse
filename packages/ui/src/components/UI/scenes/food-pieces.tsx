import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { spots, type PlateShape, type Vessel } from '../../../plate-layout';
import eggPieces from './egg-pieces';
import {
  glass, lathe, part, solid,
} from './figures';
import {
  grilled, liquid, matte, scatter, sculpt, seared, wet, type Build,
} from './food-parts';
import garden from './garden-pieces';
import organs from './organ-pieces';
import seafood from './sea-pieces';

// Food keeps its own colors in every theme (029/NFR-005).

/** A crumb of ground meat: a lump with no two sides alike. */
const crumb = () => sculpt((x, y, z) => {
  const grow = 0.075 * (1 + 0.28 * Math.sin(x * 5 + z * 3) + 0.22 * Math.sin(y * 7 - x * 4));
  return [x * grow * 1.3, y * grow * 0.85, z * grow];
}, 16);

/** The soft body under a heap of grains, so the plate does not show through. */
const mound = (color: string, size: number, reach: number, heap: number) => {
  const body = part(new THREE.SphereGeometry(1, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), matte(color));
  body.scale.set(reach * size, heap * size, reach * size);
  return body;
};

const grains = (
  piece: () => THREE.BufferGeometry,
  tones: readonly string[],
  count: number,
  reach = 0.62,
  heap = 0.26,
): Build => (size) => [
  mound(tones.at(-1)!, size, reach * 0.94, heap),
  scatter(piece(), matte('#fff'), size, {
    count, reach, tones, heap, lift: 0.02, lean: 1.2,
  }),
];

/** A fillet: thick in the middle, thin at the tail, with a soft uneven top. */
const filletGeometry = () => sculpt((x, y, z) => {
  const wide = 0.5 - 0.1 * x + 0.05 * Math.sin(x * 4);
  const thick = 0.17 - 0.045 * x + 0.02 * Math.sin(x * 7 + z * 3);
  const round = Math.sign(y) * Math.abs(y) ** 0.62;
  return [x * 0.98, 0.17 + round * (y > 0 ? thick : 0.14), z * wide + 0.09 * x * x - 0.04];
}, 96);

const fillet = (surface: () => THREE.Material): Build => (size) => {
  const meat = part(filletGeometry(), surface());
  meat.scale.setScalar(size);
  meat.rotation.y = 0.25;
  return [meat];
};

type Paint = (context: CanvasRenderingContext2D) => void;

/** The cut face of a fruit or a vegetable. Null where the browser has no 2D canvas. */
function face(paint: Paint): THREE.Texture | null {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.translate(128, 128);
  paint(context);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

const disc = (context: CanvasRenderingContext2D, color: string, radius: number, x = 0, y = 0) => {
  context.fillStyle = color;
  context.beginPath();
  context.arc(x, y, radius, 0, Math.PI * 2);
  context.fill();
};

const around = (count: number, radius: number, draw: (x: number, y: number, angle: number) => void) => {
  Array.from({ length: count }, (_, index) => (index / count) * Math.PI * 2).forEach((angle) => {
    draw(Math.cos(angle) * radius, Math.sin(angle) * radius, angle);
  });
};

const slices = (
  rim: string,
  inside: string,
  paint: Paint,
  look: { radius?: number; height?: number; count?: number; reach?: number; sear?: number } = {},
): Build => (size) => {
  const { radius = 0.27, height = 0.07, count = 6, reach = 0.5, sear = 0,
  } = look;
  const map = face((context) => {
    disc(context, inside, 180);
    paint(context);
  });
  const cut = () => wet(map === null ? inside : '#fff', { sear, rough: 0.012 + sear * 0.02 });
  const [top, bottom] = [cut(), cut()];
  if (map !== null) {
    top.map = map;
    bottom.map = map;
  }
  return [scatter(
    new THREE.CylinderGeometry(radius, radius, height, 36),
    [wet(rim), top, bottom],
    size,
    {
      count, reach, tones: ['#ffffff'], heap: 0.14, lift: height, lean: 0.24,
    },
  )];
};

/** A leaf that bends along its middle. */
function leafGeometry(width: number, length: number): THREE.BufferGeometry {
  const geometry = new THREE.PlaneGeometry(1, 1, 8, 10).rotateX(-Math.PI / 2);
  const places = geometry.getAttribute('position');
  Array.from({ length: places.count }, (_, index) => index).forEach((index) => {
    const [across, along] = [places.getX(index) * 2, places.getZ(index) * 2];
    const half = Math.sqrt(Math.max(0, 1 - along * along)) * (1 - along * 0.25);
    places.setXYZ(
      index,
      across * half * width,
      0.16 * (1 - along * along) - Math.abs(across) * 0.07 + Math.sin(along * 7) * across * 0.025,
      along * length,
    );
  });
  geometry.computeVertexNormals();
  return geometry;
}

const leaves = (tones: readonly string[], width: number, length: number, count = 15): Build => (size) => [
  scatter(leafGeometry(width, length), matte('#fff', { side: THREE.DoubleSide }), size, {
    count, reach: 0.5, tones, heap: 0.3, lift: 0.03, lean: 0.55,
  }),
];

const cubes = (tones: readonly string[], side: number, count: number, sear = 0): Build => (size) => [
  scatter(new RoundedBoxGeometry(side, side, side, 3, side * 0.16), matte('#fff', { roughness: 0.5 }, { sear, rough: 0.02 }), size, {
    count, reach: 0.5, tones, heap: 0.2, lift: side / 2, lean: 0.16,
  }),
];

const florets = (tones: readonly string[], sear = 0): Build => (size) => {
  const heads = spots(5 * size * size, 0.46 * size);
  return heads.map(({ x, z, turn }) => {
    const head = new THREE.Group();
    head.add(part(new THREE.CylinderGeometry(0.07, 0.1, 0.24, 12), matte('#a9c777'), { at: [0, 0.12, 0] }));
    const crown = spots(11, 0.17);
    const tufts = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(0.095, 1),
      matte('#fff', { roughness: 0.9, clearcoat: 0 }, { sear, rough: 0.09, grain: 22 }),
      crown.length,
    );
    const color = new THREE.Color();
    crown.forEach((tuft, index) => {
      tufts.setMatrixAt(index, new THREE.Matrix4().makeTranslation(
        tuft.x,
        0.27 + 0.12 * (1 - tuft.out * tuft.out),
        tuft.z,
      ));
      tufts.setColorAt(index, color.set(tones[tuft.tone % tones.length]!));
    });
    tufts.computeBoundingSphere();
    head.add(tufts);
    head.position.set(x, 0, z);
    head.rotation.set(Math.sin(turn * 3) * 0.5, turn, Math.cos(turn * 5) * 0.5);
    return head;
  });
};

const eggs: Build = (size) => spots(size > 1.05 ? 2 : 1, 0.42 * size).map(({ x, z, turn }) => {
  const egg = new THREE.Group();
  const outline = new THREE.Shape(Array.from({ length: 40 }, (_, index) => {
    const angle = (index / 40) * Math.PI * 2;
    const radius = 0.5 + Math.sin(angle * 3) * 0.05 + Math.cos(angle * 5) * 0.03;
    return new THREE.Vector2(Math.cos(angle) * radius, Math.sin(angle) * radius);
  }));
  egg.add(part(new THREE.ExtrudeGeometry(outline, {
    depth: 0.02, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.06, bevelSegments: 5,
  }).rotateX(-Math.PI / 2).translate(0, 0.04, 0), wet('#fffdf6', { rough: 0.03 })));
  // The crisp edge the pan leaves.
  const crisp = part(new THREE.ExtrudeGeometry(outline, {
    depth: 0.01, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.085, bevelSegments: 4,
  }).rotateX(-Math.PI / 2).translate(0, 0.02, 0), matte('#c98f45', {}, { sear: 0.7 }));
  egg.add(crisp);
  const yolk = part(new THREE.SphereGeometry(0.21, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), solid('#ffb01f'), { at: [0.05, 0.08, 0] });
  yolk.scale.y = 0.72;
  egg.add(yolk);
  egg.position.set(x, 0, z);
  egg.rotation.y = turn;
  egg.scale.setScalar(Math.min(1.25, size));
  return egg;
});

const avocado: Build = (size) => spots(3 * size * size, 0.44 * size).map(({ x, z, turn }, index) => {
  const half = new THREE.Group();
  const pear: [number, number][] = [
    [0, -0.4], [0.16, -0.37], [0.26, -0.26], [0.29, -0.12], [0.25, 0.04], [0.17, 0.2], [0.13, 0.32], [0.07, 0.4], [0, 0.42],
  ];
  const outline = new THREE.Shape([
    ...pear.map(([a, b]) => new THREE.Vector2(a, b)),
    ...pear.slice(1, -1).reverse().map(([a, b]) => new THREE.Vector2(-a, b)),
  ]);
  const layer = (grow: number, depth: number, color: string, at: number) => {
    const flat = part(new THREE.ExtrudeGeometry(outline, {
      depth, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 4, curveSegments: 20,
    }).rotateX(-Math.PI / 2), wet(color), { at: [0, at, 0] });
    flat.scale.set(grow, 1, grow);
    return flat;
  };
  half.add(layer(1, 0.14, '#33502a', 0.03), layer(0.92, 0.02, '#a9c75a', 0.17), layer(0.72, 0.02, '#e3e58c', 0.185));
  if (index % 2 === 0) {
    half.add(part(new THREE.SphereGeometry(0.13, 24, 16), solid('#6b3f22'), { at: [0, 0.22, 0.1] }));
  }
  half.position.set(x, 0, z);
  half.rotation.y = turn;
  return half;
});

const strawberries: Build = (size) => {
  const body = lathe([[0, -0.2], [0.06, -0.18], [0.13, -0.06], [0.165, 0.05], [0.14, 0.13], [0, 0.16]], 24);
  const cap = new THREE.ConeGeometry(0.13, 0.07, 6).translate(0, 0.17, 0);
  const lay = {
    count: 7, reach: 0.46, heap: 0.14, lift: 0.17, lean: 1.3,
  };
  return [
    scatter(body, solid('#fff', { roughness: 0.35 }), size, { ...lay, tones: ['#e0263c', '#cf1f35', '#ea3d4a'] }),
    scatter(cap, matte('#fff', { flatShading: true }), size, { ...lay, tones: ['#4f9a3d'] }),
  ];
};

const arcs = (
  radius: number,
  tube: number,
  arc: number,
  tones: readonly string[],
  count: number,
  heap = 0.16,
): Build => (size) => [
  scatter(new THREE.TorusGeometry(radius, tube, 12, 24, arc).rotateX(-Math.PI / 2), wet('#fff'), size, {
    count, reach: 0.5, tones, heap, lift: tube, lean: 0.45,
  }),
];

const pool = (color: string): Build => () => [
  part(new THREE.CylinderGeometry(1.42, 1.3, 0.09, 64), solid(color, { roughness: 0.18, clearcoat: 1 }), { at: [0, 0.05, 0] }),
];

const loaf: Build = (size) => {
  const outline = new THREE.Shape();
  outline.moveTo(-0.34, -0.34);
  outline.lineTo(0.34, -0.34);
  outline.lineTo(0.34, 0.12);
  outline.bezierCurveTo(0.5, 0.42, -0.5, 0.42, -0.34, 0.12);
  outline.closePath();
  const geometry = () => new THREE.ExtrudeGeometry(outline, {
    depth: 0.08, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.03, bevelSegments: 3,
  }).rotateX(-Math.PI / 2);
  return spots(2 * size * size, 0.34 * size).map(({ x, z, turn }, index) => {
    const slice = new THREE.Group();
    slice.add(part(geometry(), [matte('#eed3a1', { roughness: 0.95 }), matte('#a9682f')] as unknown as THREE.Material));
    slice.position.set(x, 0.03 + index * 0.09, z);
    slice.rotation.set(0.1 * index, turn, 0);
    return slice;
  });
};

const seeds = (count: number, radius: number, color: string, long = 9): Paint => (context) => {
  around(count, radius, (x, y, angle) => {
    context.fillStyle = color;
    context.beginPath();
    context.ellipse(x, y, long, long * 0.45, angle, 0, Math.PI * 2);
    context.fill();
  });
};

/** The segments of a citrus fruit, cut across. */
const segments = (color: string): Paint => (context) => {
  around(9, 60, (x, y, angle) => {
    context.fillStyle = color;
    context.beginPath();
    context.ellipse(x, y, 44, 18, angle, 0, Math.PI * 2);
    context.fill();
  });
};

const mushrooms: Build = (size) => {
  const lay = {
    count: 7, reach: 0.46, heap: 0.1, lift: 0.14, lean: 0.5,
  };
  return [
    scatter(new THREE.CylinderGeometry(0.06, 0.07, 0.16, 14).translate(0, -0.06, 0), matte('#fff'), size, { ...lay, tones: ['#f3e8d6'] }),
    scatter(
      new THREE.SphereGeometry(0.18, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.75, 1),
      matte('#fff', { side: THREE.DoubleSide }),
      size,
      { ...lay, tones: ['#a67c52', '#94693f', '#b88d61'] },
    ),
  ];
};

/** A flat outline with a thickness, lying on the plate. */
const slab = (outline: THREE.Shape, depth: number, material: THREE.Material, at = 0) => part(
  new THREE.ExtrudeGeometry(outline, {
    depth, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 3, curveSegments: 32,
  }).rotateX(-Math.PI / 2),
  material,
  { at: [0, at, 0] },
);

/** A slice of a round food, from its center to its edge. */
function sector(radius: number, angle: number): THREE.Shape {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  // An arc that starts a shape drops the point before it, so the straight side is drawn first.
  shape.lineTo(radius * Math.cos(angle / 2), -radius * Math.sin(angle / 2));
  shape.absarc(0, 0, radius, -angle / 2, angle / 2, false);
  shape.closePath();
  return shape;
}

/** The measure of a powder, full and level, with a little powder under it. */
const scoop: Build = (size) => {
  const group = new THREE.Group();
  const powder = '#f4dfb4';
  const plastic = () => solid('#2f6fed', { roughness: 0.35, side: THREE.DoubleSide });
  const spill = mound(powder, 1, 0.74, 0.14);
  const heap = mound(powder, 1, 0.42, 0.2);
  heap.position.y = 0.5;
  group.add(
    spill,
    part(lathe([[0, 0.06], [0.36, 0.06], [0.4, 0.1], [0.46, 0.52], [0.43, 0.52], [0.37, 0.12], [0, 0.1]]), plastic()),
    heap,
    part(new THREE.BoxGeometry(0.86, 0.05, 0.16), plastic(), { at: [0.86, 0.5, 0] }),
    part(new THREE.CylinderGeometry(0.13, 0.13, 0.05, 24), plastic(), { at: [1.28, 0.5, 0] }),
  );
  group.position.x = -0.3 * size;
  group.rotation.y = 0.5;
  group.scale.setScalar(size);
  return [group];
};

const sausages: Build = (size) => [-0.36, 0, 0.36].map((z, index) => {
  const link = new THREE.Group();
  link.add(part(new THREE.CapsuleGeometry(0.15, 1.05, 8, 24), seared('#a4522f', 0.65), { turn: [0, 0, Math.PI / 2] }));
  [-0.36, -0.12, 0.12, 0.36].forEach((x) => link.add(part(
    new THREE.CapsuleGeometry(0.02, 0.14, 4, 8),
    matte('#3a170c'),
    { at: [x, 0.145, 0], turn: [Math.PI / 2, 0, 0.6] },
  )));
  link.position.set((index % 2) * 0.1 * size, 0.15 * size, z * size);
  link.rotation.y = (index - 1) * 0.08;
  link.scale.setScalar(size);
  return link;
});

/** Strips of bacon: lean and fat in bands, waved by the heat. */
const bacon: Build = (size) => {
  const map = face((context) => {
    ['#7a2c1c', '#dfb27c', '#8c3823', '#e6bf8c', '#74291a'].forEach((color, index) => {
      // Each band starts at its own uneven line, and the next one covers its end.
      context.fillStyle = color;
      context.beginPath();
      context.moveTo(-128, 128);
      Array.from({ length: 33 }, (_, step) => -128 + step * 8).forEach((x) => {
        context.lineTo(x, -128 + index * 51.2 + (index ? Math.sin(x * 0.05 + index * 2) * 9 + Math.sin(x * 0.13) * 4 : 0));
      });
      context.lineTo(128, 128);
      context.fill();
    });
  });
  return [-0.4, 0, 0.4].map((z, row) => {
    const geometry = new THREE.BoxGeometry(1.5, 0.045, 0.32, 40, 1, 1);
    const places = geometry.getAttribute('position');
    Array.from({ length: places.count }, (_, index) => index).forEach((index) => {
      places.setY(index, places.getY(index) + 0.08 + Math.sin(places.getX(index) * 9 + row) * 0.055);
    });
    geometry.computeVertexNormals();
    const strip = part(geometry, seared(map === null ? '#8c3823' : '#fff', 0.5), { at: [0, 0, z * size], turn: [0, (row - 1) * 0.07, 0] });
    if (map !== null) (strip.material as THREE.MeshPhysicalMaterial).map = map;
    strip.scale.setScalar(size);
    return strip;
  });
};

const candies: Build = (size) => spots(6 * size * size, 0.5 * size).map(({ x, z, turn }, index) => {
  const candy = new THREE.Group();
  const color = ['#e24a5a', '#f2a81d', '#3fa66b'][index % 3]!;
  candy.add(
    part(new THREE.SphereGeometry(0.15, 24, 16), solid(color)),
    part(new THREE.ConeGeometry(0.11, 0.17, 16, 1, true), solid(color, { side: THREE.DoubleSide }), { at: [0.2, 0, 0], turn: [0, 0, Math.PI / 2] }),
    part(new THREE.ConeGeometry(0.11, 0.17, 16, 1, true), solid(color, { side: THREE.DoubleSide }), { at: [-0.2, 0, 0], turn: [0, 0, -Math.PI / 2] }),
  );
  candy.position.set(x, 0.15, z);
  candy.rotation.y = turn;
  return candy;
});

const cakeOf = (crumb: string, cream: string, icing: string): Build => (size) => {
  const slice = new THREE.Group();
  const outline = sector(1.25, 0.85);
  slice.add(
    slab(outline, 0.2, matte(crumb, {}, { rough: 0.05, grain: 18 }), 0.02),
    slab(outline, 0.05, wet(cream), 0.25),
    slab(outline, 0.2, matte(crumb, {}, { rough: 0.05, grain: 18 }), 0.33),
    slab(outline, 0.07, wet(icing), 0.56),
  );
  slice.position.x = -0.62 * size;
  slice.scale.setScalar(size);
  const turned = new THREE.Group();
  turned.rotation.y = -0.3;
  return [turned.add(slice)];
};

const pudding: Build = (size) => {
  const whole = new THREE.Group();
  whole.add(
    part(lathe([[0, 0.03], [0.82, 0.03], [0.86, 0.05], [0, 0.06]]), wet('#8a4310')),
    part(lathe([[0, 0.02], [0.62, 0.02], [0.64, 0.06], [0.5, 0.52], [0.46, 0.56], [0, 0.57]]), wet('#f0c36a')),
    part(lathe([[0, 0.55], [0.49, 0.53], [0.5, 0.57], [0.46, 0.6], [0, 0.61]]), wet('#9a4d14')),
  );
  whole.scale.setScalar(size);
  return [whole];
};

/** Two wedges with the rind to the front, leaning back so the red side shows. */
const watermelon: Build = (size) => [-0.46, 0.46].map((x, index) => {
  const wedge = new THREE.Group();
  wedge.add(
    slab(sector(1, 1.1), 0.16, wet('#2f7d3a')),
    slab(sector(0.93, 1.1), 0.17, wet('#dff0c4')),
    slab(sector(0.86, 1.1), 0.18, wet('#e8434a')),
  );
  [[0.4, 0], [0.56, 0.15], [0.56, -0.15], [0.7, 0.27], [0.7, -0.27], [0.72, 0]].forEach(([x, across]) => {
    const seed = part(new THREE.SphereGeometry(0.03, 10, 8), wet('#24120c'), { at: [x!, 0.2, across!] });
    seed.scale.set(1.5, 0.5, 1);
    wedge.add(seed);
  });
  wedge.rotation.y = -Math.PI / 2 + (index ? 0.12 : -0.12);
  const leaning = new THREE.Group();
  leaning.rotation.x = 0.6;
  leaning.position.set(x * size, 0.5 * size, -0.35 * size);
  leaning.scale.setScalar(size * 0.88);
  leaning.add(wedge);
  return leaning;
});

const beans = (tones: readonly string[]) => (
  grains(() => new THREE.CapsuleGeometry(0.045, 0.07, 6, 10), tones, 72)
);

const builders: Record<PlateShape, Build> = {
  salmon: fillet(() => wet('#e08a5c', {
    rough: 0.03,
    sear: 0.45,
    lines: {
      color: '#ffe0c8', every: 0.17, wide: 0.02, strength: 0.75,
    },
  })),
  fish: fillet(() => wet('#dfbf87', {
    rough: 0.035,
    sear: 0.65,
    lines: {
      color: '#f6e8cc', every: 0.2, wide: 0.02, strength: 0.6,
    },
  })),
  chicken: fillet(() => grilled('#d29a55', '#4a2810', 0.5)),
  beef: fillet(() => grilled('#6b402a', '#1f100a', 0.7)),
  egg: eggs,
  tofu: cubes(['#fbf5e6', '#f1e6cb', '#e7d2a4'], 0.26, 9, 0.6),
  cheese: cubes(['#f7cf55', '#f2c043', '#fadc7a'], 0.22, 11),
  sweetPotato: cubes(['#e8833a', '#d9712b', '#f09a55'], 0.24, 10, 0.6),
  potato: cubes(['#f0d98c', '#e8cb73', '#f6e5a8'], 0.24, 10, 0.65),
  chocolate: cubes(['#4b2a1a', '#5d3622', '#3c2013'], 0.2, 8),
  yogurt: pool('#fffaf0'),
  drink: pool('#dfae52'),
  chickpea: grains(() => new THREE.SphereGeometry(0.075, 14, 10), ['#e9c47a', '#dcb263', '#cf9f50'], 64),
  bean: beans(['#6a3021', '#7c3a28', '#4c1f14']),
  rice: grains(() => new THREE.CapsuleGeometry(0.02, 0.07, 4, 8), ['#fffdf6', '#f7f0df', '#ece2c9'], 230),
  quinoa: grains(() => new THREE.SphereGeometry(0.033, 8, 6), ['#ecd9a8', '#dcc487', '#c9ab66'], 240),
  oat: grains(() => new THREE.SphereGeometry(0.06, 10, 8).scale(1, 0.35, 0.75), ['#ecd5a6', '#dfc288', '#cfae70'], 110),
  almond: (size) => [scatter(new THREE.SphereGeometry(0.12, 18, 12).scale(1.25, 0.5, 0.72), matte('#fff'), size, {
    count: 16, reach: 0.5, tones: ['#b5713d', '#9d5d2e', '#c58349'], heap: 0.14, lift: 0.05, lean: 0.8,
  })],
  cashew: arcs(0.1, 0.05, 3.5, ['#f0dab0', '#e5c991', '#f7e8c8'], 17),
  pasta: arcs(0.3, 0.026, 4.4, ['#f6d98a', '#efca6c', '#fae5a8'], 34, 0.3),
  bread: loaf,
  broccoli: florets(['#3f8f3a', '#2f7a30', '#56a548']),
  cauliflower: florets(['#f6efdb', '#ece2c6', '#fffaf0'], 0.45),
  spinach: leaves(['#2f7a37', '#3c8d43', '#276a30'], 0.2, 0.3),
  kale: leaves(['#2c6b45', '#39805a', '#215638'], 0.27, 0.32),
  lettuce: leaves(['#8cc152', '#a5d46a', '#74ad3e'], 0.3, 0.33, 12),
  tomato: slices('#c92a1e', '#ea4a35', (context) => {
    disc(context, '#f36f52', 104);
    around(5, 62, (x, y) => disc(context, '#c8321f', 30, x, y));
    around(5, 62, (x, y) => {
      disc(context, '#f7cf7d', 6, x - 9, y - 6);
      disc(context, '#f7cf7d', 6, x + 8, y + 8);
    });
  }),
  cucumber: slices('#3f7d35', '#d9edb4', (context) => {
    disc(context, '#c6e29a', 80);
    seeds(9, 48, '#f3f8d8', 13)(context);
  }),
  zucchini: slices('#4d8a35', '#f0eeb4', (context) => {
    disc(context, '#e6e39a', 78);
    seeds(10, 50, '#fbfade', 11)(context);
  }, { sear: 0.7 }),
  carrot: slices('#d9681c', '#f58a2e', (context) => {
    disc(context, '#ffa94f', 58);
    seeds(12, 84, '#e57420', 16)(context);
  }, { radius: 0.21, height: 0.08, count: 9 }),
  onion: slices('#a04a8c', '#f7eaf4', (context) => {
    [108, 80, 54, 28].forEach((radius) => {
      disc(context, '#b9689f', radius);
      disc(context, '#f7eaf4', radius - 8);
    });
  }, { radius: 0.23, height: 0.05, sear: 0.6 }),
  banana: slices('#efd169', '#fbf0c4', (context) => {
    disc(context, '#f7e6a4', 62);
    seeds(3, 22, '#8a6a34', 9)(context);
  }, { radius: 0.22, height: 0.09, count: 9 }),
  apple: slices('#c8252f', '#fdf5dc', (context) => {
    disc(context, '#f6e9bd', 46);
    seeds(5, 30, '#5b3419', 11)(context);
  }, { radius: 0.3, height: 0.06, count: 5 }),
  pear: slices('#a5b53a', '#fbf6d8', (context) => {
    disc(context, '#f1ebbb', 50);
    seeds(4, 24, '#6b4a22', 11)(context);
  }, { radius: 0.3, height: 0.06, count: 5 }),
  citrus: slices('#7fae2e', '#f4f8cf', segments('#c6dc62')),
  orange: slices('#f0a321', '#fff3cf', segments('#f9b63a')),
  mango: cubes(['#ffb93c', '#f7a62a', '#ffc95f'], 0.23, 11),
  grape: (size) => [scatter(new THREE.SphereGeometry(0.14, 20, 14), wet('#fff'), size, {
    count: 13, reach: 0.5, tones: ['#5b2a5e', '#6d3570', '#4a2150'], heap: 0.14, lift: 0.13,
  })],
  garlic: (size) => [scatter(new THREE.SphereGeometry(0.11, 18, 12).scale(1.35, 0.75, 0.75), wet('#fff'), size, {
    count: 8, reach: 0.4, tones: ['#f3dfb0', '#e6c88c'], heap: 0.08, lift: 0.08,
  })],
  redPepper: arcs(0.24, 0.05, 2.6, ['#d92f22', '#e8402f', '#b8241b'], 14),
  greenPepper: arcs(0.24, 0.05, 2.6, ['#4c9a35', '#64b246', '#3a7d29'], 14),
  eggplant: slices('#4a2359', '#f3ecc9', seeds(7, 60, '#c9b884', 8), { sear: 0.85 }),
  mushroom: mushrooms,
  corn: grains(() => new THREE.SphereGeometry(0.055, 10, 8).scale(1, 0.8, 0.8), ['#ffd34d', '#f8c22f', '#e0a11f'], 110),
  pea: grains(() => new THREE.SphereGeometry(0.075, 14, 10), ['#8cc85a', '#76b545', '#5d9836'], 64),
  avocado,
  strawberry: strawberries,
  oil: (size) => [scatter(new THREE.SphereGeometry(0.08, 18, 10).scale(1, 0.3, 1), solid('#e3b52c', {
    transparent: true, opacity: 0.85, roughness: 0.08, clearcoat: 1,
  }), Math.max(0.7, size), {
    count: 14, reach: 1.25, tones: ['#ffe28a', '#ffd25c'], lift: 0.03, lean: 0,
  })],
  honey: (size) => [scatter(new THREE.SphereGeometry(0.1, 18, 10).scale(1, 0.32, 1), solid('#d98a14', {
    transparent: true, opacity: 0.9, roughness: 0.06, clearcoat: 1,
  }), Math.max(0.7, size), {
    count: 14, reach: 1.1, tones: ['#f0a62c', '#d98a14'], lift: 0.04, lean: 0,
  })],
  seed: grains(() => new THREE.SphereGeometry(0.034, 8, 6).scale(1.5, 0.7, 1), ['#5a4a3c', '#7b6a58', '#3b3029'], 150, 0.5, 0.14),
  scoop,
  sausage: sausages,
  coldCut: slices('#8e2f33', '#cf7b76', (context) => {
    around(9, 74, (x, y) => disc(context, '#f3d9cd', 11, x, y));
    around(4, 34, (x, y) => disc(context, '#f3d9cd', 9, x, y));
  }, {
    radius: 0.36, height: 0.045, count: 6, reach: 0.5,
  }),
  bacon,
  mince: grains(crumb, ['#6d452f', '#80563c', '#583421'], 90, 0.7, 0.3),
  candy: candies,
  cake: cakeOf('#5a3220', '#8a5a3c', '#3d1f12'),
  vanillaCake: cakeOf('#eec97e', '#fff3dc', '#fdf0d2'),
  pudding,
  watermelon,
  blackBean: beans(['#241c22', '#32272e', '#191317']),
  whiteBean: beans(['#f1e4c6', '#e8d7b2', '#f8efd9']),
  paleBean: beans(['#c08f63', '#cfa377', '#a97749']),
  lentil: grains(() => new THREE.SphereGeometry(0.05, 12, 8).scale(1, 0.45, 1), ['#8a6a3a', '#9b7a48', '#74572d'], 130),
  soy: grains(() => new THREE.SphereGeometry(0.062, 14, 10).scale(1.12, 0.95, 0.95), ['#e8cf94', '#dcc081', '#cfb06d'], 84),
  hazelnut: (size) => [scatter(new THREE.SphereGeometry(0.115, 20, 14), matte('#fff', {}, { sear: 0.35, rough: 0.01 }), size, {
    count: 15, reach: 0.52, tones: ['#d9ae72', '#c99a5c', '#e6c491'], heap: 0.14, lift: 0.1,
  })],
  whiteCheese: cubes(['#fdf8ea', '#f7efd9', '#fffdf5'], 0.22, 11),
  papaya: cubes(['#f27d3a', '#e96c2c', '#f7924f'], 0.23, 11),
  plum: (size) => [scatter(new THREE.SphereGeometry(0.2, 24, 18).scale(1.12, 1, 1), wet('#fff'), size, {
    count: 6, reach: 0.48, tones: ['#5a1f3a', '#70284a', '#431630'], heap: 0.05, lift: 0.19,
  })],
  purpleCabbage: leaves(['#6a2f6e', '#7d3f82', '#542258'], 0.3, 0.33, 12),
  seaweed: leaves(['#1f3a2a', '#2a4a35', '#15291d'], 0.2, 0.42, 15),
  ...eggPieces,
  ...garden,
  ...organs,
  ...seafood,
  mound: (size) => [
    mound('#c49a5e', size, 0.55, 0.3),
    scatter(new THREE.IcosahedronGeometry(0.1, 1), matte('#fff'), size, {
      count: 26, reach: 0.56, tones: ['#d8b27a', '#c99e60', '#b98a4a'], heap: 0.28, lean: 1,
    }),
  ],
};

/** One food in 3D, standing on the plate with its middle at zero. */
export default function foodPiece(shape: PlateShape, size: number): THREE.Group {
  const group = new THREE.Group();
  group.add(...builders[shape](size));
  group.traverse((one) => {
    const mesh = one as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
  });
  return group;
}

/** A food served alone in a glass, a shaker, or a bowl: what is inside keeps its own color. */
export function vesselPiece({ kind, tone }: Vessel): THREE.Group {
  const group = new THREE.Group();
  if (kind === 'glass') {
    group.add(
      part(lathe([[0, 0.05], [0.3, 0.05], [0.4, 0.98], [0, 0.98]]), liquid(tone)),
      part(lathe([[0, 0], [0.34, 0], [0.47, 1.2], [0.44, 1.2], [0.32, 0.04], [0, 0.04]]), glass()),
    );
  } else if (kind === 'shaker') {
    const plastic = () => solid('#2f6fed', { roughness: 0.35 });
    group.add(
      part(lathe([[0, 0.05], [0.31, 0.05], [0.4, 0.92], [0, 0.92]]), liquid(tone)),
      part(lathe([[0, 0], [0.35, 0], [0.48, 1.24], [0.45, 1.24], [0.33, 0.04], [0, 0.04]]), glass()),
      // The lid, with its spout and the loop that carries it.
      part(lathe([[0, 1.46], [0.4, 1.44], [0.47, 1.38], [0.52, 1.2], [0.5, 1.18], [0.46, 1.2], [0, 1.22]]), plastic()),
      part(new THREE.CylinderGeometry(0.13, 0.15, 0.2, 28), plastic(), { at: [0.2, 1.52, 0] }),
      part(new THREE.CylinderGeometry(0.15, 0.15, 0.07, 28), solid('#f4f7ff'), { at: [0.2, 1.65, 0] }),
      part(new THREE.TorusGeometry(0.15, 0.035, 12, 32), plastic(), { at: [-0.22, 1.48, 0] }),
      // The marks of the measure.
      ...[0.36, 0.56, 0.76].map((y) => part(
        new THREE.TorusGeometry(0.352 + y * 0.105, 0.008, 6, 24, 0.7).rotateX(Math.PI / 2).rotateY(-1.2),
        solid('#ffffff'),
        { at: [0, y, 0] },
      )),
    );
  } else {
    group.add(
      part(lathe([[0, 0], [0.4, 0], [0.44, 0.05], [0.74, 0.42], [0.78, 0.5], [0.73, 0.5], [0.4, 0.09], [0, 0.07]]), solid('#3f6fd8', { side: THREE.DoubleSide })),
      part(lathe([[0, 0.4], [0.5, 0.41], [0.68, 0.43], [0.69, 0.42], [0, 0.3]]), liquid(tone)),
    );
  }
  return group;
}
