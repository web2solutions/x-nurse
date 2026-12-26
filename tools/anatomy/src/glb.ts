import { MeshoptEncoder } from 'meshoptimizer/encoder';

export type Organ = {
  name: string;
  /** What the scene reads: the tone, and the training group of a muscle. */
  extras: Record<string, string>;
  points: Float32Array;
  normals: Float32Array;
  /** How open each corner is to the light, from 0 to 1. */
  open: Float32Array;
  /** The place in the grain of the muscle, and the share of tendon; muscles only. */
  fibers?: Float32Array;
  /** The point of the photograph for each corner; the body with skin only. */
  photo?: Float32Array;
  /** 1 where the body is dressed; the body with skin only. */
  cloth?: Float32Array;
  /** Two shares for each corner: where a collateral shows on the skin or on the hair. */
  marks?: Float32Array;
  faces: Uint32Array;
};

const pad = (bytes: Uint8Array, fill = 0): Uint8Array => {
  const whole = new Uint8Array(Math.ceil(bytes.length / 4) * 4).fill(fill);
  whole.set(bytes);
  return whole;
};
const round = (value: number, most: number): number => (
  Math.round(Math.max(-1, Math.min(1, value)) * most));

/**
 * Writes one glTF binary: a node an organ, whole-number corners, and every buffer packed with
 * EXT_meshopt_compression. All organs share one frame, so they stay aligned to the last step.
 */
export async function writeGlb(organs: readonly Organ[], copyright: string): Promise<Uint8Array> {
  await MeshoptEncoder.ready;
  const chunks: Uint8Array[] = [];
  let offset = 0;
  let virtual = 0;
  const views: object[] = [];
  const accessors: object[] = [];
  const add = (
    packed: Uint8Array,
    count: number,
    stride: number,
    mode: 'ATTRIBUTES' | 'TRIANGLES',
  ) => {
    const chunk = pad(packed);
    const byteLength = count * stride;
    views.push({
      buffer: 1,
      byteOffset: virtual,
      byteLength,
      ...(mode === 'ATTRIBUTES' ? { byteStride: stride, target: 34962 } : { target: 34963 }),
      extensions: {
        EXT_meshopt_compression: {
          buffer: 0, byteOffset: offset, byteLength: packed.length, byteStride: stride, count, mode,
        },
      },
    });
    chunks.push(chunk);
    offset += chunk.length;
    virtual += Math.ceil(byteLength / 4) * 4;
    return views.length - 1;
  };
  const kind = new Map<unknown, number>([
    [Int16Array, 5122], [Int8Array, 5120], [Uint8Array, 5121], [Uint16Array, 5123],
  ]);
  const attribute = (
    values: Int16Array | Int8Array | Uint8Array | Uint16Array,
    count: number,
    type: string,
    extra: object = {},
  ) => {
    const stride = values.byteLength / count;
    const bytes = new Uint8Array(values.buffer, values.byteOffset, values.byteLength);
    const bufferView = add(
      MeshoptEncoder.encodeVertexBuffer(bytes, count, stride),
      count,
      stride,
      'ATTRIBUTES',
    );
    accessors.push({
      bufferView,
      componentType: kind.get(values.constructor) ?? 5121,
      normalized: true,
      count,
      type,
      ...extra,
    });
    return accessors.length - 1;
  };
  const meshes = organs.map((organ) => {
    const faces = new Uint32Array(organ.faces);
    const [remap, count] = MeshoptEncoder.reorderMesh(faces, true, true);
    const places = new Int16Array(count * 4);
    const ways = new Int8Array(count * 4);
    const fibers = new Int16Array(count * 4);
    const photo = new Uint16Array(count * 2);
    const light = new Uint8Array(count * 4).fill(255);
    const [low, high] = [[32767, 32767, 32767], [-32767, -32767, -32767]];
    remap.forEach((to, from) => {
      if (to === 0xffffffff) return;
      [0, 1, 2].forEach((axis) => {
        const value = round(organ.points[from * 3 + axis]! / 2, 32767);
        places[to * 4 + axis] = value;
        low[axis] = Math.min(low[axis]!, value);
        high[axis] = Math.max(high[axis]!, value);
        ways[to * 4 + axis] = round(organ.normals[from * 3 + axis]!, 127);
      });
      light.fill(Math.round(organ.open[from]! * 255), to * 4, to * 4 + 3);
      if (organ.marks) {
        [0, 1].forEach((axis) => {
          light[to * 4 + 1 + axis] = Math.round(organ.marks![from * 2 + axis]! * 255);
        });
      }
      if (organ.cloth) light[to * 4 + 3] = Math.round(organ.cloth[from]! * 255);
      if (organ.photo) {
        [0, 1].forEach((axis) => {
          photo[to * 2 + axis] = Math.round(
            Math.max(0, Math.min(1, organ.photo![from * 2 + axis]!)) * 65535,
          );
        });
      }
      if (organ.fibers) {
        [0, 1, 2, 3].forEach((axis) => {
          fibers[to * 4 + axis] = round(organ.fibers![from * 4 + axis]!, 32767);
        });
      }
    });
    const POSITION = attribute(places, count, 'VEC3', { min: low, max: high });
    const NORMAL = attribute(ways, count, 'VEC3');
    const attributes = {
      POSITION,
      NORMAL,
      COLOR_0: attribute(light, count, 'VEC4'),
      ...(organ.photo ? { TEXCOORD_0: attribute(photo, count, 'VEC2') } : {}),
      ...(organ.fibers ? { _FIBER: attribute(fibers, count, 'VEC4') } : {}),
    };
    const small = count < 65536;
    const list = small ? new Uint16Array(faces) : faces;
    const packed = MeshoptEncoder.encodeIndexBuffer(new Uint8Array(list.buffer), list.length, small
      ? 2 : 4);
    accessors.push({
      bufferView: add(packed, list.length, small ? 2 : 4, 'TRIANGLES'),
      componentType: small ? 5123
        : 5125,
      count: list.length,
      type: 'SCALAR',
    });
    return { primitives: [{ attributes, indices: accessors.length - 1 }] };
  });
  const json = pad(new TextEncoder().encode(JSON.stringify({
    asset: { version: '2.0', generator: '@x-nurse/anatomy', copyright },
    extensionsUsed: ['KHR_mesh_quantization', 'EXT_meshopt_compression'],
    extensionsRequired: ['KHR_mesh_quantization', 'EXT_meshopt_compression'],
    scene: 0,
    scenes: [{ nodes: organs.map((_, index) => index) }],
    nodes: organs.map(({ name, extras }, mesh) => ({
      name, mesh, scale: [2, 2, 2], extras,
    })),
    meshes,
    accessors,
    bufferViews: views,
    buffers: [{ byteLength: offset },
      { byteLength: virtual, extensions: { EXT_meshopt_compression: { fallback: true } } }],
  })), 0x20);
  const file = new Uint8Array(28 + json.length + offset);
  const head = new DataView(file.buffer);
  [0x46546c67, 2, file.length, json.length, 0x4e4f534a]
    .forEach((value, index) => head.setUint32(index * 4, value, true));
  file.set(json, 20);
  head.setUint32(20 + json.length, offset, true);
  head.setUint32(24 + json.length, 0x004e4942, true);
  let at = 28 + json.length;
  chunks.forEach((chunk) => { file.set(chunk, at); at += chunk.length; });
  return file;
}
