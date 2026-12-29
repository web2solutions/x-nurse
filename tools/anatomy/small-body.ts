import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { writeGlb } from './src/glb';
import { normalsOf, SCALE, type Mesh } from './src/mesh';

/**
 * A body of a few boxes with the names of the real atlases, for the tests of the commands. The
 * atlases are too big for the repository, and each developer downloads them (decision 0051).
 */
type Point = readonly [x: number, y: number, z: number];
type Block = {
  name: string; at: Point; half?: Point;
  /** How far the lowest row stands from the highest one. */
  lean?: Point;
};

const ROWS = 20;
/** A closed box with many rows, so a tool can look for its ends. */
function blockOf({ at, half = [0.03, 0.03, 0.03], lean = [0, 0, 0] }: Omit<Block, 'name'>): Mesh {
  const points: number[] = [];
  const faces: number[] = [];
  const sides = [[-1, 1], [1, 1], [1, -1], [-1, -1]] as const;
  for (let row = 0; row <= ROWS; row += 1) {
    const share = row / ROWS;
    sides.forEach(([x, z]) => points.push(
      at[0] + x * half[0] + lean[0] * (1 - share),
      at[1] + (share * 2 - 1) * half[1],
      at[2] + z * half[2] + lean[2] * (1 - share),
    ));
    if (row < ROWS) {
      sides.forEach((_, side) => {
        const [a, b] = [row * 4 + side, row * 4 + ((side + 1) % 4)];
        faces.push(a, b, b + 4, a, b + 4, a + 4);
      });
    }
  }
  const top = ROWS * 4;
  faces.push(2, 1, 0, 3, 2, 0, top, top + 1, top + 2, top, top + 2, top + 3);
  return { points: Float32Array.from(points), faces: Uint32Array.from(faces) };
}

/** One OBJ file of BodyParts3D: millimeters, Z up, and the name in the header. */
function objOf(block: Block, concept: string): string {
  const { points, faces } = blockOf(block);
  const lines = ['# File ID : small', `# Concept ID : ${concept}`, `# English name : ${block.name}`];
  for (let at = 0; at < points.length; at += 3) {
    const [x, y, z] = [points[at]!, points[at + 1]!, points[at + 2]!];
    lines.push(`v ${x / SCALE} ${-90 - z / SCALE} ${(y + 1.55) / SCALE - 78.12}`);
  }
  for (let at = 0; at < faces.length; at += 3) {
    lines.push(`f ${faces[at]! + 1}//1 ${faces[at + 1]! + 1}//1 ${faces[at + 2]! + 1}//1`);
  }
  return lines.join('\n');
}

/** The bones that give the pose, by their file. */
const posing: [file: string, block: Block][] = [
  ['FJ2810', { name: 'Skin of the head', at: [0, 1.42, 0.114], half: [0.17, 0.21, 0.209] }],
  ['FJ3262', {
    name: 'Left humerus', at: [0.3, 0.82, 0], half: [0.02, 0.27, 0.02], lean: [0.12, 0, -0.02],
  }],
  ['FJ3277', {
    name: 'Left radius', at: [0.42, 0.33, 0], half: [0.02, 0.22, 0.02], lean: [0.08, 0, 0.02],
  }],
  ['FJ3259', {
    name: 'Left femur', at: [0.17, -0.31, 0], half: [0.02, 0.44, 0.02], lean: [0, 0, 0.02],
  }],
  ['FJ3282', {
    name: 'Left tibia', at: [0.17, -1.12, 0], half: [0.02, 0.37, 0.02], lean: [0, 0, -0.03],
  }],
  ['FJ3186', { name: 'Distal phalanx of left middle finger', at: [0.55, -0.08, 0.05] }],
  ['FJ3240', { name: 'Distal phalanx of left thumb', at: [0.5, 0.04, 0.12] }],
  ['FJ3179', { name: 'Distal phalanx of left second toe', at: [0.19, -1.52, 0.18], half: [0.02, 0.02, 0.02] }],
];

const both = (name: string, [x, y, z]: Point, half?: Point): Block[] => (
  [['Left', 1], ['Right', -1]] as const).map(([side, way]) => (
  { name: `${side} ${name}`, at: [x * way, y, z], ...(half ? { half } : {}) }));

const organs: Block[] = [
  { name: 'Frontal bone', at: [0, 1.5, 0.2] }, ...both('parietal bone', [0.05, 1.56, 0]),
  { name: 'Pituitary gland', at: [0, 1.4, 0.05] }, { name: 'Mandible', at: [0, 1.28, 0.2] },
  { name: 'Left middle frontal gyrus', at: [0.05, 1.5, 0.15] }, { name: 'Right amygdala', at: [-0.05, 1.4, 0.05] },
  { name: 'Thyroid cartilage', at: [0, 1.1, 0.06] }, { name: 'Left common carotid artery', at: [0.04, 1.12, 0.03] },
  { name: 'Sternocostal part of right pectoralis major', at: [-0.12, 0.85, 0.15] },
  { name: 'Body of sternum', at: [0, 0.8, 0.16], half: [0.03, 0.12, 0.01] },
  { name: 'Wall of ventricle', at: [0.03, 0.75, 0.06] }, { name: 'Left lobe of liver', at: [-0.05, 0.5, 0.05] },
  { name: 'Pancreas', at: [0, 0.45, 0.02] }, ...both('kidney', [0.1, 0.42, -0.08]),
  { name: 'Third lumbar vertebra', at: [0, 0.35, -0.1] }, ...both('longissimus thoracis', [0.05, 0.7, -0.14]),
  ...both('iliocostalis lumborum', [0.06, 0.35, -0.14]), { name: 'Long head of left biceps brachii', at: [0.25, 0.7, 0.02] },
  { name: 'Left brachial artery', at: [0.24, 0.65, 0] }, { name: 'Right median antebrachial vein', at: [-0.24, 0.5, 0] },
  { name: 'Right external oblique', at: [-0.18, 0.4, 0.08] }, { name: 'Left internal pudendal vein', at: [0.04, 0.05, 0] },
  { name: 'Prostate', at: [0, 0.03, 0.02] }, { name: 'Corpus cavernosum of penis', at: [0, -0.02, 0.1] },
  { name: 'Left testis', at: [0.03, -0.08, 0.08] }, { name: 'Right epididymis', at: [-0.03, -0.08, 0.06] },
  { name: 'Right vastus lateralis', at: [-0.2, -0.4, 0.03] }, { name: 'Left patella', at: [0.17, -0.74, 0.08] },
  { name: 'Left popliteal vein', at: [0.16, -0.8, -0.03] }, ...both('hip bone', [0.1, 0.12, 0], [0.06, 0.1, 0.06]),
  { name: 'Urinary bladder', at: [0, 0.08, 0.06] }, { name: 'Diaphragm', at: [0, 0.6, 0], half: [0.25, 0.02, 0.12] },
  { name: 'Trachea', at: [0, 1, 0.02] }, ...both('fifth rib', [0.28, 0.82, 0], [0.01, 0.2, 0.12]),
  ...[1.05, 0.8, 0.45].map((y, at): Block => ({ name: `Intervertebral disk ${at + 1}`, at: [0, y, -0.1], half: [0.03, 0.01, 0.03] })),
  ...both('anterior segmental bronchus', [0.14, 0.95, 0]), ...both('superior segmental bronchus', [0.14, 0.75, -0.03]),
  { name: 'Lateral segmental bronchus', at: [-0.14, 0.8, 0.05] }, { name: 'Superior lingular artery', at: [0.14, 0.85, 0.04] },
  { name: 'Part of nothing', at: [0, 0.6, 0] },
];

const name = (at: number) => `FMA${1000 + at}`;

async function writeAtlas(folder: string): Promise<void> {
  await mkdir(folder, { recursive: true });
  const all: [string, Block][] = [
    ...posing, ...organs.map((block, at): [string, Block] => [`FJ9${String(at).padStart(3, '0')}`, block])];
  await Promise.all(all.map(([file, block], at) => (
    writeFile(path.join(folder, `${file}.obj`), objOf(block, name(at))))));
}

/** The bodies of the figure of muscles, in meters: a box for each muscle, bone, and eye. */
const figure: Record<string, [matter: string, block: Block][]> = {
  muscles: [
    ...([
      ['Pectoralis major muscle', [0.12, 0.85, 0.15]], ['Latissimus dorsi muscle', [0.14, 0.6, -0.16]],
      ['Deltoid muscle', [0.3, 1, 0.05]], ['Biceps brachii muscle', [0.38, 0.7, 0.05]],
      ['External abdominal oblique muscle', [0.2, 0.4, 0.12]], ['Rectus abdominis muscle', [0.05, 0.4, 0.14]],
      ['Gluteus maximus muscle', [0.12, 0.05, -0.16]], ['Rectus femoris muscle', [0.17, -0.3, 0.08]],
    ] as [string, Point][]).map(([own, at]): [string, Block] => ['muscle', { name: own, at, half: [0.05, 0.12, 0.03] }]),
    ['muscle', { name: 'Platysma', at: [0, 1.1, 0.1] }],
    ['tendon', { name: 'Calcaneal tendon', at: [0.17, -1.3, -0.05] }],
  ],
  skeleton: [['bone', { name: 'Frontal bone', at: [0, 1.5, 0.12] }], ['tooth', { name: 'Molar', at: [0.02, 1.3, 0.15] }]],
  organs: [['eye', { name: 'Eyeball', at: [0.056, 1.36, 0.13] }], ['cartilage', { name: 'Nasal septum', at: [0, 1.33, 0.2] }]],
};

/** A glTF binary from its two parts. */
function binary(json: object, body: Uint8Array): Uint8Array {
  const text = new TextEncoder().encode(JSON.stringify(json));
  const head = new Uint8Array(Math.ceil(text.length / 4) * 4).fill(0x20);
  head.set(text);
  const file = new Uint8Array(28 + head.length + body.length);
  const view = new DataView(file.buffer);
  [0x46546c67, 2, file.length, head.length, 0x4e4f534a]
    .forEach((value, at) => view.setUint32(at * 4, value, true));
  file.set(head, 20);
  view.setUint32(20 + head.length, body.length, true);
  view.setUint32(24 + head.length, 0x004e4942, true);
  file.set(body, 28 + head.length);
  return file;
}

async function writeFigure(folder: string): Promise<void> {
  await mkdir(folder, { recursive: true });
  await Promise.all(Object.entries(figure).map(async ([file, blocks]) => {
    const packed = await writeGlb(blocks.map(([, block]) => {
      const mesh = blockOf(block);
      const points = mesh.points.map((value, at) => (
        (value + [0, 1.555, -0.02][at % 3]!) / 1.836));
      return {
        ...mesh,
        points,
        normals: normalsOf(mesh),
        open: new Float32Array(points.length / 3).fill(1),
        name: block.name,
        extras: {},
      };
    }), 'small');
    const long = new DataView(packed.buffer).getUint32(12, true);
    const json = JSON.parse(new TextDecoder().decode(packed.subarray(20, 20 + long))) as {
      meshes: { primitives: object[] }[];
    };
    // The export of the atlas names the matter of each part by its material.
    json.meshes.forEach(({ primitives }, material) => (
      primitives.forEach((own) => Object.assign(own, { material }))));
    await writeFile(path.join(folder, `${file}.glb`), binary({
      ...json, materials: blocks.map(([matter]) => ({ name: `k:${matter}` })),
    }, packed.subarray(28 + long)));
  }));
}

/** The organs of the woman, in a frame of their own as in the Human Reference Atlas. */
const real: Block[] = [
  ...([['L', 1], ['R', -1]] as const).flatMap(([side, way]): Block[] => [
    { name: `VH_F_ilium_compact_${side}`, at: [0.05 * way, 1, 0], half: [0.03, 0.05, 0.03] },
    { name: `VH_F_pubis_compact_${side}`, at: [0.02 * way, 0.97, 0.02], half: [0.01, 0.01, 0.01] },
    { name: `VH_F_fat_${side}`, at: [0.08 * way, 1.4, 0.05], half: [0.05, 0.05, 0.04] },
    { name: `VH_F_nipple_${side}`, at: [0.08 * way, 1.4, 0.1], half: [0.005, 0.005, 0.005] },
    { name: `VH_F_areola_${side}`, at: [0.08 * way, 1.4, 0.095], half: [0.01, 0.01, 0.004] },
  ]),
  { name: 'VH_F_sacrum', at: [0, 1, -0.03], half: [0.02, 0.03, 0.01] }, { name: 'VH_F_urinary_bladder', at: [0, 0.99, 0.01], half: [0.015, 0.015, 0.01] },
  { name: 'VH_F_left_ovary', at: [0.03, 1.01, 0], half: [0.01, 0.01, 0.01] }, { name: 'VH_F_left_uterine_tube', at: [0.02, 1.015, 0], half: [0.01, 0.004, 0.004] },
  { name: 'VH_F_uterus', at: [0, 1.005, 0], half: [0.012, 0.02, 0.01] }, { name: 'VH_F_cervix', at: [0, 0.98, 0], half: [0.006, 0.006, 0.006] },
  { name: 'VH_F_mammary_lobes_L', at: [0.08, 1.4, 0.06], half: [0.02, 0.02, 0.02] }, { name: 'VH_F_lactiferous_ducts_L', at: [0.08, 1.4, 0.07], half: [0.01, 0.01, 0.02] },
  { name: 'VH_F_something_else', at: [0, 1, 0] },
];

async function writeReference(folder: string): Promise<void> {
  await mkdir(folder, { recursive: true });
  const views: object[] = [];
  const accessors: object[] = [];
  const chunks: Uint8Array[] = [];
  let offset = 0;
  const add = (values: Float32Array | Uint32Array, wide: number, componentType: number) => {
    const bytes = new Uint8Array(values.buffer);
    views.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length });
    chunks.push(bytes);
    offset += bytes.length;
    return accessors.push({
      bufferView: views.length - 1, componentType, count: values.length / wide,
    }) - 1;
  };
  const meshes = real.map((block) => {
    const { points, faces } = blockOf(block);
    return {
      name: block.name,
      primitives: [{
        attributes: { POSITION: add(points, 3, 5126) }, indices: add(faces, 1, 5125),
      }],
    };
  });
  await writeFile(path.join(folder, 'woman.glb'), binary({
    accessors, bufferViews: views, meshes, nodes: [{ name: 'root' }, ...real.map((block, mesh) => ({ name: block.name, mesh }))],
  }, new Uint8Array(Buffer.concat(chunks))));
}

const joints: Record<string, Point> = {
  pelvis: [0, 0.6, 0],
  neck: [0, 6, 0],
  jaw: [0, 6.2, 1],
  'l-eye': [0.335, 7.29, 1.3],
  'r-eye': [-0.335, 7.29, 1.3],
  'l-shoulder': [1.5, 5.2, 0],
  'l-elbow': [3.2, 3.4, -0.2],
  'l-hand': [4.8, 2, 0],
  'l-finger-3-4': [5.6, 1.2, 0.2],
  'l-finger-2-1': [5, 1.8, 0.5],
  'l-upper-leg': [0.9, 0.3, 0],
  'l-knee': [1, -3.8, 0.2],
  'l-ankle': [1, -7.6, -0.2],
  'l-toe-2-4': [1.1, -8.1, 1],
};

/** The open mesh of MakeHuman, in decimeters: a tube with a head, and a cube at each joint. */
function openBody() {
  const points: Point[] = [];
  const lines: string[] = [];
  const heights = [
    ...Array.from({ length: 24 }, (_, at) => -8.1 + at * 0.5),
    ...Array.from({ length: 34 }, (_, at) => 3.75 + at * 0.144)];
  const across = 12;
  const deep = 5;
  const around = (y: number): Point[] => {
    const [wide, front, back] = y > 6.1 ? [0.9, 1.7, -0.5] : [1.7, 1, -0.9];
    const x = (at: number) => wide - (at / across) * wide * 2;
    const z = (at: number) => front + (at / deep) * (back - front);
    return [
      ...Array.from({ length: across }, (_, at): Point => [-x(at), y, front]),
      ...Array.from({ length: deep }, (_, at): Point => [wide, y, z(at)]),
      ...Array.from({ length: across }, (_, at): Point => [x(at), y, back]),
      ...Array.from({ length: deep }, (_, at): Point => [-wide, y, z(deep - at)]),
    ];
  };
  heights.forEach((y) => points.push(...around(y)));
  const ring = (across + deep) * 2;
  const skin = points.length;
  lines.push('g body');
  for (let row = 0; row < heights.length - 1; row += 1) {
    for (let at = 0; at < ring; at += 1) {
      const [a, b] = [row * ring + at, row * ring + ((at + 1) % ring)];
      lines.push(`f ${[a, b, b + ring, a + ring].map((corner) => `${corner + 1}/${corner + 1}`).join(' ')}`);
    }
  }
  Object.entries(joints).forEach(([joint, [x, y, z]]) => {
    const start = points.length + 1;
    for (let corner = 0; corner < 8; corner += 1) {
      const off = (far: boolean) => (far ? 0.02 : -0.02);
      points.push([x + off(corner % 2 > 0), y + off(corner % 4 > 1), z + off(corner > 3)]);
    }
    lines.push(`g joint-${joint}`, `f ${[0, 1, 2, 3].map((at) => `${start + at}/1`).join(' ')}`, `f ${[4, 5, 6, 7].map((at) => `${start + at}/1`).join(' ')}`);
  });
  return {
    points,
    skin,
    text: [
      ...points.map((point) => `v ${point.join(' ')}`),
      ...points.map(([x, y]) => `vt ${(x + 6) / 12} ${(y + 9) / 18}`),
      ...lines,
    ].join('\n'),
  };
}

async function writePeople(men: string, women: string): Promise<void> {
  await Promise.all([men, women].map((folder) => mkdir(folder, { recursive: true })));
  const { points, text, skin } = openBody();
  const where = (test: (point: Point) => boolean, share = 1): [number, number][] => (
    points.flatMap((point, at) => (test(point) ? [[at, share] as [number, number]] : [])));
  const side = ([x, y]: Point) => x > 1.6 && y > 4 && y < 5.4;
  const weights = {
    spine05: where(([x, y]) => y < 5.8 && Math.abs(x) < 1.75),
    'upperarm01.L': where(side, 0.2),
    'upperarm01.R': where(([x, y, z]) => side([-x, y, z]), 0.2),
    neck01: where(([, y]) => y >= 5.8 && y < 6),
    neck03: where(([, y]) => y >= 6 && y < 6.15),
    head: where(([, y]) => y >= 6.15),
  };
  const target = (move: (point: Point) => Point | null) => ['# a shape', ...points.slice(0, skin)
    .flatMap((point, at) => {
      const way = move(point);
      return way ? [`${at} ${way.join(' ')}`] : [];
    }), ''].join('\n');
  const still = target(([, y]) => (y > 5 && y < 5.2 ? [0, 0, 0.02] : null));
  await Promise.all([
    writeFile(path.join(men, 'base.obj'), text),
    writeFile(path.join(men, 'weights.default.json'), JSON.stringify({ weights })),
    ...['caucasian-male-young', 'universal-male-young-maxmuscle-averageweight'].map((file) => (
      writeFile(path.join(men, `${file}.target.gz`), gzipSync(still)))),
    writeFile(path.join(women, 'caucasian-female-young.target'), still),
    // The chest of the woman stands out around two places.
    writeFile(path.join(women, 'universal-female-young-averagemuscle-averageweight.target'), target(([x, y, z]) => (
      z > 0.9 && Math.hypot(Math.abs(x) - 0.76, y - 4.02) < 0.5 ? [0, 0, 0.6] : null))),
    writeFile(path.join(women, 'universal-female-young-maxmuscle-averageweight.target'), target(([x, y]) => (
      y > 1 && y < 3 ? [-x * 0.1, 0, 0] : null))),
  ]);
}

/** The pieces tied to the body: a square before the face for each one. */
const pieces = ['eyes/high-poly/high-poly', 'eyelashes/eyelashes01/eyelashes01', 'eyebrows/eyebrow001/eyebrow001',
  'eyebrows/eyebrow010/eyebrow010', 'hair/short02/short02', 'hair/long01/long01'];
const photographs = ['skins/mindfront_skin_male_african_middleage/skin_male_african_middleage.png',
  'skins/mindfront_skin_male_african_middleage/skin_male_african_middleage_NRM.png',
  'skins/mindfront_skin_male_african_middleage/skin_male_african_middleage_SPEC.png',
  'skins/young_caucasian_female/young_lightskinned_female_diffuse.png', 'eyes/materials/brown_eye.png',
  'eyelashes/eyelashes01/eyelashes01.png', 'eyebrows/eyebrow001/eyebrow001.png', 'eyebrows/eyebrow010/eyebrow010.png',
  'hair/short02/short02_diffuse.png', 'hair/long01/long01_diffuse.png'];

async function writeAssets(folder: string): Promise<void> {
  const { points, skin } = openBody();
  const near = (goal: Point) => points.slice(0, skin).reduce((best, point, at) => (
    Math.hypot(...point.map((value, axis) => value - goal[axis]!))
      < Math.hypot(...points[best]!.map((value, axis) => value - goal[axis]!)) ? at : best), 0);
  const square: Point[] = [[-0.4, 8, 1.7], [0.4, 8, 1.7], [0.4, 8.4, 1.7], [-0.4, 8.4, 1.7]];
  const [a, b, c, d] = square.map(near);
  const low = near([0, -8, 1]);
  await Promise.all([...pieces, ...photographs].map((file) => (
    mkdir(path.join(folder, path.dirname(file)), { recursive: true }))));
  await Promise.all(pieces.flatMap((file) => [
    writeFile(path.join(folder, `${file}.mhclo`), [
      `x_scale ${a} ${b} 0.8`, `y_scale ${low} ${d} 16`, `z_scale ${near([0, 7, 1.7])} ${near([0, 7, -0.5])} 2.2`,
      'verts 0', String(a), `${b} ${b} ${b} 1 0 0 0 0 0.1`, `${c} ${c} ${d} 0.5 0.5 0 0 0 0.1`, String(d), '', 'material small.mhmat',
    ].join('\n')),
    writeFile(path.join(folder, `${file}.obj`), ['vt 0 0', 'vt 1 0', 'vt 1 1', 'vt 0 1', 'f 1/1 2/2 3/3 4/4'].join('\n')),
  ]));
  await Promise.all(photographs.map((file) => writeFile(path.join(folder, file), file)));
}

/** Writes every folder the commands read, and gives their addresses. */
export default async function writeSmallBody(root: string) {
  const [atlas, muscles, men, women, reference, assets] = ['atlas', 'muscles', 'men', 'women', 'reference', 'assets']
    .map((folder) => path.join(root, folder)) as [string, string, string, string, string, string];
  await Promise.all([
    writeAtlas(atlas), writeFigure(muscles), writePeople(men, women), writeReference(reference),
    writeAssets(assets),
  ]);
  return {
    atlas, muscles, men, women, reference, assets,
  };
}
