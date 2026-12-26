import { MeshoptDecoder } from 'meshoptimizer/decoder';
import { weld, type AtlasPart, type Mesh } from './mesh.ts';
import type { Place } from './systems.ts';

/** Meters of Z-Anatomy to units of the scene, so its body stands where the other atlas does. */
const SCALE = 1.836;
const place = (x: number, y: number, z: number): [number, number, number] => (
  [x * SCALE, y * SCALE - 1.555, z * SCALE + 0.02]);

type Accessor = {
  bufferView: number; byteOffset?: number; componentType: number; normalized?: boolean;
  count: number; type: 'SCALAR' | 'VEC3';
};
type Packed = {
  byteOffset?: number; byteLength: number; byteStride: number; count: number; mode: string;
  filter?: string;
};
type Gltf = {
  accessors: Accessor[];
  bufferViews: { extensions: { EXT_meshopt_compression: Packed } }[];
  meshes: {
    primitives: { attributes: { POSITION: number }; indices: number; material: number }[];
  }[];
  materials: { name: string }[];
  nodes: { name: string; mesh?: number; translation?: number[]; scale?: number[] }[];
};

const readers = {
  5122: ['getInt16', 2, 32767],
  5123: ['getUint16', 2, 65535],
  5125: ['getUint32', 4, 1],
  5126: ['getFloat32', 4, 1],
} as const;

export type EcorchePart = AtlasPart & {
  /** What the atlas paints it as: `muscle`, `tendon`, `bone`. */
  matter: string;
};

/** Reads one file of the Z-Anatomy export: a glTF binary packed with EXT_meshopt_compression. */
export async function readEcorche(file: string, bytes: Uint8Array): Promise<EcorchePart[]> {
  await MeshoptDecoder.ready;
  const head = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const long = head.getUint32(12, true);
  const gltf = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + long))) as Gltf;
  const body = bytes.subarray(28 + long);
  const views = gltf.bufferViews.map(({ extensions: { EXT_meshopt_compression: own } }) => {
    const out = new Uint8Array(own.count * own.byteStride);
    const start = own.byteOffset ?? 0;
    MeshoptDecoder.decodeGltfBuffer(
      out,
      own.count,
      own.byteStride,
      body.subarray(start, start + own.byteLength),
      own.mode,
      own.filter,
    );
    return { data: new DataView(out.buffer), stride: own.byteStride };
  });
  const values = (index: number): number[] => {
    const {
      bufferView, byteOffset = 0, componentType, normalized, count, type,
    } = gltf
      .accessors[index]!;
    const reader = readers[componentType as keyof typeof readers];
    if (!reader) throw new Error(`${file} holds numbers of a kind this reader does not know.`);
    const [read, size, most] = reader;
    const { data, stride } = views[bufferView]!;
    const wide = type === 'VEC3' ? 3 : 1;
    return Array.from({ length: count * wide }, (_, at) => {
      const value = data[read](
        byteOffset + Math.floor(at / wide) * stride + (at % wide) * size,
        true,
      );
      return normalized ? Math.max(-1, value / most) : value;
    });
  };
  return gltf.nodes.flatMap(({
    name, mesh, translation = [0, 0, 0], scale = [1, 1, 1],
  }) => (
    mesh === undefined ? [] : gltf.meshes[mesh]!.primitives.map((own): EcorchePart => {
      const points = values(own.attributes.POSITION)
        .map((value, at) => value * scale[at % 3]! + translation[at % 3]!);
      const placed: number[] = [];
      for (let at = 0; at < points.length; at += 3) {
        placed.push(...place(points[at]!, points[at + 1]!, points[at + 2]!));
      }
      return {
        file,
        name,
        matter: gltf.materials[own.material]!.name.replace('k:', ''),
        mesh: weld(placed, values(own.indices)),
      };
    })));
}

/**
 * What the figure leaves out: the thin sheet over the neck and the one over the temple, as in a
 * plate that shows the muscles, and the small bones of the ear, whose source forbids commercial
 * use (decision 0051).
 */
const left = /^(platysma|temporoparietalis|incus|malleus|stapes|sinus of|nucleus pulposus|levator palpebrae)/u;

type Rule = readonly [RegExp, string, string];
const rules: readonly Rule[] = [
  [/pectoralis major/u, 'Peitoral maior', 'chest'],
  [/pectoralis minor|subclavius/u, 'Peitoral menor', 'chest'],
  [/serratus anterior/u, 'Serrátil anterior', 'chest'],
  [/deltoid/u, 'Deltoide', 'shoulders'],
  [/supraspinatus/u, 'Supraespinal', 'shoulders'],
  [/trapezius/u, 'Trapézio', 'back'],
  [/latissimus/u, 'Latíssimo do dorso', 'back'],
  [/rhomboid|levator scapulae/u, 'Romboides', 'back'],
  [/infraspinatus|teres (major|minor)|subscapularis/u, 'Manguito e redondos', 'back'],
  [/spinalis|longissimus|iliocostalis|splenius|serratus posterior|rotatores|multifidus|intertransversarii|levatores|interspinales|quadratus lumborum/u, 'Eretores da espinha', 'back'],
  [/biceps brachii|brachialis|coracobrachialis/u, 'Bíceps e braquial', 'arms'],
  [/triceps brachii|anconeus/u, 'Tríceps', 'arms'],
  [/brachioradialis|carpi|palmaris longus|pronator|supinator|flexor digitorum (superf|prof)|flexor pollicis longus|extensor (digitorum$|digitorum\.|digiti|indicis|pollicis)|abductor pollicis longus/u, 'Antebraço', 'arms'],
  [/rectus abdominis|pyramidalis/u, 'Reto abdominal', 'core'],
  [/external abdominal oblique/u, 'Oblíquo externo', 'core'],
  [/internal abdominal oblique|transversus abdominis/u, 'Oblíquo interno e transverso', 'core'],
  [/gluteus/u, 'Glúteos', 'glutes'],
  [/tensor fasciae|piriformis|gemellus|obturator|quadratus femoris/u, 'Rotadores do quadril',
    'glutes'],
  [/rectus femoris|vastus/u, 'Quadríceps', 'legs'],
  [/sartorius/u, 'Sartório', 'legs'],
  [/adductor (brevis|longus|magnus|minimus)|gracilis|pectineus/u, 'Adutores', 'legs'],
  [/biceps femoris|semimembranosus|semitendinosus/u, 'Posteriores da coxa', 'legs'],
  [/gastrocnemius|soleus|plantaris/u, 'Panturrilha', 'legs'],
  [/tibialis|fibularis|popliteus|(flexor|extensor) (hallucis|digitorum) longus/u, 'Perna', 'legs'],
  [/psoas|iliacus/u, 'Iliopsoas', 'other'],
  [/intercostal|transversus thoracis/u, 'Intercostais', 'other'],
  [/sternocleidomastoid/u, 'Esternocleidomastóideo', 'other'],
  [/hyoid|digastric|scalenus|longus c|capitis|thyroid|thyro|crico|aryten|pharyn|glossus/u,
    'Pescoço', 'other'],
  [/abductor|interossei|lumbrical|opponens|flexor|adductor|extensor|plantae/u, 'Mãos e pés',
    'other'],
  [/coccygeus|pubo|anal sphincter/u, 'Assoalho pélvico', 'other'],
  [/./u, 'Face', 'other'],
];

/** Where one part of the figure belongs, or null for a part the figure leaves out. */
export function ecorchePlace({ name, matter }: Pick<EcorchePart, 'name' | 'matter'>): Omit<Place, 'system'> | null {
  const own = name.toLowerCase().replace(/^\(|\)/gu, '');
  if (left.test(own)) return null;
  if (matter === 'eye') return { label: 'Olhos', tone: 'eye', group: 'other' };
  if (matter === 'iris') return { label: 'Olhos', tone: 'iris', group: 'other' };
  if (matter === 'bone' || matter === 'tooth') {
    return { label: matter === 'bone' ? 'Ossos' : 'Dentes', tone: matter, group: 'other' };
  }
  if (matter === 'cartilage') return { label: 'Cartilagens', tone: 'cartilage', group: 'other' };
  if (matter === 'tendon') return { label: 'Tendões e ligamentos', tone: 'tendon', group: 'other' };
  if (matter !== 'muscle') return null;
  const [, label, group] = rules.find(([shape]) => shape.test(own))!;
  return { label, tone: 'muscle', group };
}

/** How far each side of the middle the sheath of the straight muscle reaches, by height. */
const sheath = (y: number): number => {
  const share = Math.max(0, Math.min(1, (y - 0.03) / 0.62));
  return 0.018 + 0.128 * Math.sqrt(share);
};

/** Opens the front of the oblique muscles, whose flat tendon hides the straight muscle. */
export function opened({ points, faces }: Mesh): Mesh {
  const kept: number[] = [];
  for (let at = 0; at < faces.length; at += 3) {
    const corners = [faces[at]!, faces[at + 1]!, faces[at + 2]!];
    const covers = corners.every((corner) => (
      points[corner * 3 + 2]! > 0.04
      && Math.abs(points[corner * 3]!) < sheath(points[corner * 3 + 1]!)));
    if (!covers) kept.push(...corners);
  }
  return weld(kept.flatMap((corner) => [...points.subarray(corner * 3, corner * 3 + 3)]), kept
    .map((_, index) => index));
}

const CELL = 0.004;
/** The thickest a muscle can be, in cells. */
const DEEP = 60;

/**
 * How much of a tendon each corner is, from 0 to 1. A muscle runs out into a tendon where it is
 * much thinner than its belly; a muscle that is flat all over has no such place.
 */
export function tendonsOf({ points, faces }: Mesh, normals: Float32Array): Float32Array {
  const taken = new Set<number>();
  const key = (x: number, y: number, z: number) => (
    (Math.round(x / CELL) + 512) * 4194304 + (Math.round(y / CELL) + 1024) * 2048
      + Math.round(z / CELL) + 512);
  const near = new Map<number, Set<number>>();
  for (let at = 0; at < faces.length; at += 3) {
    const own = [faces[at]!, faces[at + 1]!, faces[at + 2]!];
    const [a, b, c] = own.map((corner) => [...points.subarray(corner * 3, corner * 3 + 3)]) as [
      number[], number[], number[]];
    const cuts = Math.min(24, Math.ceil(Math.max(
      Math.hypot(...a.map((value, axis) => value - b[axis]!)),
      Math.hypot(...a.map((value, axis) => value - c[axis]!)),
      Math.hypot(...b.map((value, axis) => value - c[axis]!)),
    ) / CELL) + 1);
    for (let i = 0; i <= cuts; i += 1) {
      for (let j = 0; j <= cuts - i; j += 1) {
        const [u, v] = [i / cuts, j / cuts];
        const [x, y, z] = [0, 1, 2].map((axis) => (
          a[axis]! * (1 - u - v) + b[axis]! * u + c[axis]! * v)) as [number, number, number];
        taken.add(key(x, y, z));
      }
    }
    own.forEach((corner) => {
      const beside = near.get(corner) ?? new Set();
      own.forEach((other) => beside.add(other));
      near.set(corner, beside);
    });
  }
  const count = points.length / 3;
  const thick = Float32Array.from({ length: count }, (_, corner) => {
    const at = corner * 3;
    for (let step = 2; step < DEEP; step += 1) {
      const far = step * CELL;
      if (taken.has(key(
        points[at]! - normals[at]! * far,
        points[at + 1]! - normals[at + 1]! * far,
        points[at + 2]! - normals[at + 2]! * far,
      ))) return far;
    }
    return CELL * 2;
  });
  const smooth = (values: Float32Array): Float32Array => values.map((value, corner) => {
    const beside = near.get(corner);
    if (!beside) return value;
    let sum = 0;
    beside.forEach((other) => { sum += values[other]!; });
    return sum / beside.size;
  });
  let even: Float32Array = thick;
  for (let turn = 0; turn < 6; turn += 1) even = smooth(even);
  const belly = [...even].sort((a, b) => a - b)[Math.floor(count * 0.85)] ?? 0;
  if (belly < CELL * 4.5) return new Float32Array(count);
  return even.map((value) => Math.max(0, Math.min(1, (0.46 - value / belly) / 0.2)));
}
