import { describe, expect, it } from 'bun:test';
import { writeGlb } from './glb.ts';
import {
  fibersOf, normalsOf, place, readPart,
} from './mesh.ts';
import { lobeOf, placesOf } from './systems.ts';

/** A long thin box along the height of the body, in millimeters. */
const box = [
  '# English name : Left biceps brachii',
  ...[[0, 0], [10, 0], [10, -10], [0, -10]].flatMap(([x, y]) => [`v ${x} ${y} 0`, `v ${x} ${y} 200`]),
  ...['1 3 2', '3 4 2', '3 5 4', '5 6 4', '5 7 6', '7 8 6', '7 1 8', '1 2 8', '1 5 3', '1 7 5', '2 4 6', '2 6 8']
    .map((face) => `f ${face}`),
].join('\n');

describe('the atlas tool (decision 0051)', () => {
  it('turns millimeters into the scene: height up, front to the viewer', () => {
    const [low, high] = [place(0, 0, 0), place(0, 0, 100)];
    expect(high[1]).toBeGreaterThan(low[1]);
    expect(place(0, -50, 0)[2]).toBeGreaterThan(low[2]);
    expect(place(50, 0, 0)[0]).toBeGreaterThan(low[0]);
  });

  it('reads a part with its name, and joins the corners it shares', () => {
    const part = readPart('FJ1.obj', box);
    expect(part.name).toBe('Left biceps brachii');
    expect(part.mesh.points).toHaveLength(8 * 3);
    expect(part.mesh.faces).toHaveLength(12 * 3);
    const normals = normalsOf(part.mesh);
    for (let at = 0; at < normals.length; at += 3) {
      expect(Math.hypot(normals[at]!, normals[at + 1]!, normals[at + 2]!)).toBeCloseTo(1, 3);
    }
  });

  it('runs the fibers along the muscle, with a tendon at both ends', () => {
    const { mesh } = readPart('FJ1.obj', box);
    const fibers = fibersOf(mesh);
    const along = Array.from({ length: 8 }, (_, index) => fibers[index * 4 + 2]!);
    const long = place(0, 0, 200)[1] - place(0, 0, 0)[1];
    expect(Math.max(...along) - Math.min(...along)).toBeCloseTo(long, 2);
    const tendon = Array.from({ length: 8 }, (_, index) => fibers[index * 4 + 3]);
    expect(tendon).toEqual(Array(8).fill(1));
  });

  it('puts a named part in its systems, and nothing it does not know', () => {
    expect(placesOf('Left biceps brachii')[0]).toMatchObject({ system: 'muscular', group: 'arms' });
    expect(placesOf('Pancreas').map(({ system }) => system).sort()).toEqual(['digestive', 'endocrine']);
    expect(placesOf('Something new')).toEqual([]);
    const first = (name: string) => {
      const [own] = placesOf(name);
      return [own?.system, own?.label, own?.tone];
    };
    expect(first('Great cardiac vein')).toEqual(['cardiovascular', 'Vasos do coração', 'vein']);
    expect(first('Left coronary artery')).toEqual(['cardiovascular', 'Vasos do coração', 'artery']);
    // The trunk carries blood without oxygen, so it has the color of a vein.
    expect(first('Pulmonary trunk')).toEqual(['cardiovascular', 'Artérias', 'vein']);
    expect(first('Calcaneal tendon')).toEqual(['muscular', 'Tendão de Aquiles', 'tendon']);
    // An eye shows with the nerves and with the face.
    expect(placesOf('Left iris').map(({ system, tone }) => [system, tone]))
      .toEqual([['nervous', 'iris'], ['muscular', 'iris']]);
    expect(lobeOf('Something new')).toBeFalsy();
  });

  it('writes a binary glTF that carries the credit of the license', async () => {
    const { mesh } = readPart('FJ1.obj', box);
    const bytes = await writeGlb([{
      ...mesh,
      name: 'Bíceps',
      normals: normalsOf(mesh),
      open: new Float32Array(8).fill(1),
      extras: { tone: 'bone' },
    }], 'BodyParts3D');
    const head = new DataView(bytes.buffer, bytes.byteOffset);
    expect(head.getUint32(0, true)).toBe(0x46546c67);
    expect(head.getUint32(8, true)).toBe(bytes.length);
    const text = new TextDecoder().decode(bytes.subarray(20, 20 + head.getUint32(12, true)));
    const json = JSON.parse(text) as {
      asset: { copyright: string }; nodes: object[];
    };
    expect(json.asset.copyright).toBe('BodyParts3D');
    expect(json.nodes).toHaveLength(1);
  });
});
