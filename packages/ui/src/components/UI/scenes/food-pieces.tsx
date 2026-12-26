import * as THREE from 'three';
import { spots, type PlateShape } from '../../../plate-layout';
import { lathe, part, solid } from './figures';

// Food keeps its own colors in every theme (029/NFR-005).

type Build = (size: number) => THREE.Object3D[];
type Scatter = {
  count: number;
  reach: number;
  tones: readonly string[];
  /** How high the pieces in the middle stand. */
  heap?: number;
  lift?: number;
  /** How far a piece leans, in radians. */
  lean?: number;
  grow?: number;
};

const matte = (color: string, extra: THREE.MeshPhysicalMaterialParameters = {}) => solid(color, {
  roughness: 0.62, metalness: 0, clearcoat: 0.18, clearcoatRoughness: 0.5, ...extra,
});
const wet = (color: string) => matte(color, { roughness: 0.38, clearcoat: 0.6 });

/** Many equal pieces in one draw call, heaped in the middle. */
function scatter(
  geometry: THREE.BufferGeometry,
  material: THREE.Material | THREE.Material[],
  size: number,
  {
    count, reach, tones, heap = 0, lift = 0, lean = 0.5, grow = 1,
  }: Scatter,
): THREE.InstancedMesh {
  const places = spots(count * size * size, reach * size);
  const mesh = new THREE.InstancedMesh(geometry, material, places.length);
  const holder = new THREE.Object3D();
  const color = new THREE.Color();
  places.forEach(({
    x, z, turn, tone, out,
  }, index) => {
    holder.position.set(x, lift + heap * size * (1 - out * out) + (tone % 3) * 0.012, z);
    holder.rotation.set(Math.sin(turn * 3) * lean, turn, Math.cos(turn * 5) * lean);
    holder.scale.setScalar(grow * (0.9 + tone * 0.05));
    holder.updateMatrix();
    mesh.setMatrixAt(index, holder.matrix);
    mesh.setColorAt(index, color.set(tones[tone % tones.length]!));
  });
  mesh.computeBoundingSphere();
  return mesh;
}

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

/** The outline of a fillet: the same one the flat drawing uses. */
function filletGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.92, 0.12);
  shape.bezierCurveTo(-0.88, -0.42, 0.08, -0.58, 0.8, -0.28);
  shape.bezierCurveTo(1.04, -0.14, 0.88, 0.3, 0.52, 0.44);
  shape.bezierCurveTo(-0.08, 0.62, -0.88, 0.52, -0.92, 0.12);
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 0.1, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.09, bevelSegments: 6, curveSegments: 28,
  });
  return geometry.rotateX(-Math.PI / 2).translate(0, 0.08, 0);
}

const fillet = (color: string, mark: string, width: number, marks: number): Build => (size) => {
  const group = new THREE.Group();
  group.add(part(filletGeometry(), wet(color)));
  Array.from({ length: marks }, (_, index) => index).forEach((index) => {
    const at = (index - (marks - 1) / 2) * (1.25 / marks);
    group.add(part(
      new THREE.CapsuleGeometry(width, 0.62 - Math.abs(at) * 0.35, 4, 10),
      matte(mark),
      { at: [at, 0.262 - width * 0.55, -0.02], turn: [Math.PI / 2, 0, 0.45] },
    ));
  });
  group.scale.setScalar(size);
  group.rotation.y = 0.25;
  return [group];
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
  look: { radius?: number; height?: number; count?: number; reach?: number } = {},
): Build => (size) => {
  const { radius = 0.27, height = 0.07, count = 6, reach = 0.5 } = look;
  const map = face((context) => {
    disc(context, inside, 180);
    paint(context);
  });
  const cut = () => (map === null ? wet(inside) : wet('#fff'));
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

const cubes = (tones: readonly string[], side: number, count: number): Build => (size) => [
  scatter(new THREE.BoxGeometry(side, side, side, 1, 1, 1), matte('#fff', { roughness: 0.5 }), size, {
    count, reach: 0.5, tones, heap: 0.2, lift: side / 2, lean: 0.16,
  }),
];

const florets = (tones: readonly string[]): Build => (size) => {
  const heads = spots(5 * size * size, 0.46 * size);
  return heads.map(({ x, z, turn }) => {
    const head = new THREE.Group();
    head.add(part(new THREE.CylinderGeometry(0.07, 0.1, 0.24, 12), matte('#a9c777'), { at: [0, 0.12, 0] }));
    const crown = spots(11, 0.17);
    const tufts = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(0.095, 1),
      matte('#fff', { roughness: 0.9, clearcoat: 0, flatShading: true }),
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
  }).rotateX(-Math.PI / 2).translate(0, 0.04, 0), wet('#fffdf6')));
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

const builders: Record<PlateShape, Build> = {
  salmon: fillet('#f2875f', '#ffd2ba', 0.022, 6),
  fish: fillet('#efe4cf', '#c9a878', 0.03, 3),
  chicken: fillet('#dfa75f', '#5f3516', 0.04, 4),
  beef: fillet('#7a3f2a', '#33170d', 0.042, 4),
  shellfish: arcs(0.17, 0.075, 4.2, ['#f7a084', '#f28b6d', '#ffc1a8'], 7),
  egg: eggs,
  eggWhite: (size) => [scatter(new THREE.SphereGeometry(0.17, 16, 12).scale(1.2, 0.6, 1), wet('#fff'), size, {
    count: 12, reach: 0.5, tones: ['#fffdf6', '#f8f2e2'], heap: 0.16, lift: 0.08,
  })],
  tofu: cubes(['#fbf5e6', '#f1e6cb', '#e7d2a4'], 0.26, 9),
  cheese: cubes(['#f7cf55', '#f2c043', '#fadc7a'], 0.22, 11),
  sweetPotato: cubes(['#e8833a', '#d9712b', '#f09a55'], 0.24, 10),
  potato: cubes(['#f0d98c', '#e8cb73', '#f6e5a8'], 0.24, 10),
  chocolate: cubes(['#4b2a1a', '#5d3622', '#3c2013'], 0.2, 8),
  yogurt: pool('#fffaf0'),
  drink: pool('#dfae52'),
  chickpea: grains(() => new THREE.SphereGeometry(0.075, 14, 10), ['#e9c47a', '#dcb263', '#cf9f50'], 64),
  bean: grains(() => new THREE.CapsuleGeometry(0.045, 0.07, 6, 10), ['#6a3021', '#7c3a28', '#4c1f14'], 72),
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
  cauliflower: florets(['#f6efdb', '#ece2c6', '#fffaf0']),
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
  }),
  carrot: slices('#d9681c', '#f58a2e', (context) => {
    disc(context, '#ffa94f', 58);
    seeds(12, 84, '#e57420', 16)(context);
  }, { radius: 0.21, height: 0.08, count: 9 }),
  onion: slices('#a04a8c', '#f7eaf4', (context) => {
    [108, 80, 54, 28].forEach((radius) => {
      disc(context, '#b9689f', radius);
      disc(context, '#f7eaf4', radius - 8);
    });
  }, { radius: 0.23, height: 0.05 }),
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
    count: 8, reach: 0.4, tones: ['#fffaf0', '#f3e8d2'], heap: 0.08, lift: 0.08,
  })],
  redPepper: arcs(0.24, 0.05, 2.6, ['#d92f22', '#e8402f', '#b8241b'], 14),
  greenPepper: arcs(0.24, 0.05, 2.6, ['#4c9a35', '#64b246', '#3a7d29'], 14),
  eggplant: slices('#4a2359', '#f3ecc9', seeds(7, 60, '#c9b884', 8)),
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
