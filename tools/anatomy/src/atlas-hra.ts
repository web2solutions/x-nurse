import { weld, type Mesh } from './mesh.ts';

type Accessor = {
  bufferView: number; byteOffset?: number; componentType: number; count: number;
};
type Gltf = {
  accessors: Accessor[];
  bufferViews: { byteOffset?: number; byteLength: number; byteStride?: number }[];
  meshes: {
    name: string; primitives: { attributes: { POSITION: number }; indices: number }[];
  }[];
  nodes: { name: string; mesh?: number }[];
};
export type Real = { name: string; mesh: Mesh };

/**
 * Reads one file of the Human Reference Atlas: a plain glTF binary in meters, with every organ
 * of the woman in one frame (decision 0051).
 */
export function readHra(bytes: Uint8Array): Real[] {
  const head = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const long = head.getUint32(12, true);
  const gltf = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + long))) as Gltf;
  const start = bytes.byteOffset + 28 + long;
  const values = (index: number, wide: number): number[] => {
    const {
      bufferView, byteOffset = 0, componentType, count,
    } = gltf.accessors[index]!;
    const view = gltf.bufferViews[bufferView]!;
    const read = ({ 5123: ['getUint16', 2], 5125: ['getUint32', 4], 5126: ['getFloat32', 4] } as const)[componentType as 5123 | 5125 | 5126];
    if (!read) throw new Error('The file holds numbers of a kind this reader does not know.');
    const data = new DataView(bytes.buffer, start + (view.byteOffset ?? 0) + byteOffset);
    const stride = view.byteStride ?? read[1] * wide;
    return Array.from({ length: count * wide }, (_, at) => (
      data[read[0]](Math.floor(at / wide) * stride + (at % wide) * read[1], true)));
  };
  return gltf.nodes.flatMap(({ name, mesh }) => (mesh === undefined ? []
    : gltf.meshes[mesh]!.primitives.map((own) => ({
      name, mesh: weld(values(own.attributes.POSITION, 3), values(own.indices, 1)),
    }))));
}
