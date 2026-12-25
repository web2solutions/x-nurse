/// <reference lib="dom" />
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import bodyPlaces, { type Part } from './body-places.ts';
import { writeGlb, type Organ } from './glb.ts';
import { normalsOf, readPart, type Mesh } from './mesh.ts';
import {
  cornersOf, dressed, piece, posed, rounded, slice, type Box, type Landmarks, type Person,
} from './person.ts';
import Shade from './shade.ts';

const credit = 'MakeHuman base mesh, targets, and system assets, CC0 1.0. Posed to the body of BodyParts3D, © The Database Center for Life Science, CC BY 4.0.';

/** How much of each shape of MakeHuman the body takes: a trained young man. */
const shapes: [string, number][] = [
  ['caucasian-male-young', 1], ['universal-male-young-maxmuscle-averageweight', 1.35],
];
/** The pieces tied to the body, with the photograph of each one and its side in pixels. */
type Piece = [
  tone: string, label: string, folder: string, name: string, photo: string, side: number,
];
const pieces: Piece[] = [
  ['eyes', 'Olhos', 'eyes/high-poly', 'high-poly', 'eyes/materials/brown_eye.png', 512],
  ['brow', 'Sobrancelhas', 'eyebrows/eyebrow001', 'eyebrow001', 'eyebrows/eyebrow001/eyebrow001.png', 512],
  ['lash', 'Cílios', 'eyelashes/eyelashes01', 'eyelashes01', 'eyelashes/eyelashes01/eyelashes01.png', 512],
  ['hair', 'Cabelo', 'hair/short02', 'short02', 'hair/short02/short02_diffuse.png', 1024],
];
const skinPhoto = 'skins/young_caucasian_male/young_lightskinned_male_diffuse.png';

const [atlas, base, assets] = process.argv.slice(2);
if (!atlas || !base || !assets) {
  throw new Error('Usage: bun run person <folder of the BodyParts3D OBJ files> <folder of the MakeHuman mesh, targets, and weights> <folder of the MakeHuman system assets>');
}
const root = path.resolve(import.meta.dir, '../../..');
const target = path.join(root, 'apps/site/public/anatomia');
await MeshoptSimplifier.ready;

const part = async (file: string): Promise<Part> => {
  const text = await readFile(path.join(atlas, `${file}.obj`), 'utf8');
  return { ...readPart(file, text), concept: /Concept ID : (\w+)/u.exec(text)?.[1] ?? '' };
};
const mesh = async (file: string) => (await part(file)).mesh;
const text = (file: string) => readFile(path.join(base, file), 'utf8');
const [skin, humerus, radius, femur, tibia, finger, thumb, toe] = await Promise.all([
  'FJ2810', 'FJ3262', 'FJ3277', 'FJ3259', 'FJ3282', 'FJ3186', 'FJ3240', 'FJ3179'].map(mesh)) as [Mesh, Mesh, Mesh, Mesh, Mesh, Mesh, Mesh, Mesh];

/** The head of the atlas, from the chin up. */
const CHIN = 1.25;
const skull: Box = { low: [9, 9, 9], high: [-9, -9, -9] };
for (let at = 0; at < skin.points.length; at += 3) {
  if (skin.points[at + 1]! >= CHIN) {
    [0, 1, 2].forEach((axis) => {
      skull.low[axis] = Math.min(skull.low[axis]!, skin.points[at + axis]!);
      skull.high[axis] = Math.max(skull.high[axis]!, skin.points[at + axis]!);
    });
  }
}
const goal: Omit<Landmarks, 'pelvis' | 'neck'> = {
  shoulder: slice([humerus], 0.9, 1),
  elbow: slice([humerus], 0, 0.08),
  wrist: slice([radius], 0, 0.08),
  finger: slice([finger], 0, 0.4),
  thumb: slice([thumb], 0, 1),
  hip: slice([femur], 0.9, 1),
  knee: slice([femur], 0, 0.06),
  ankle: slice([tibia], 0.03, 0.12),
  toe: slice([toe], 0, 1),
};
const { points, source, carried } = posed(
  await text('base.obj'),
  await Promise.all(shapes.map(async ([name, share]) => ({
    bytes: new Uint8Array(await readFile(path.join(base, `${name}.target.gz`))), share,
  }))),
  (JSON.parse(await text('weights.default.json')) as { weights: Record<string, [number, number][]> }).weights,
  goal,
  skull,
);
const smooth = rounded(points, source.photo, source.corners);
const cloth = dressed(smooth, carried);
const whole = cornersOf(smooth.points, smooth.photo, smooth.corners);
// The light of a corner is the one of its place, so a seam of the photograph does not show.
const flat = Uint32Array.from(whole.faces, (corner) => whole.places[corner]!);
const places = Float32Array.from(smooth.points);
const ways = normalsOf({ points: places, faces: flat });
const open = new Shade([{ points: places, faces: flat }]).of(places, ways, flat);
const over = <T extends Float32Array>(values: T, size: number) => (
  Float32Array.from([...whole.places].flatMap((place) => (
    Array.from({ length: size }, (_, axis) => values[place * size + axis]!)))));
const reduced = ({ faces, points: own, photo }: Person, most: number): Uint32Array => {
  const { simplifyWithAttributes } = MeshoptSimplifier;
  const weights = [0.4, 0.4];
  const flags = ['ErrorAbsolute' as const];
  return simplifyWithAttributes(faces, own, 3, photo, 2, weights, null, 0, most, flags)[0];
};
const organs: Organ[] = [{
  name: 'Pele',
  extras: { label: 'Pele', tone: 'skin' },
  points: whole.points,
  photo: whole.photo,
  normals: over(ways, 3),
  open: over(open, 1),
  cloth: over(cloth, 1),
  faces: reduced(whole, 0.0004),
}, ...await Promise.all(pieces.map(async ([tone, label, folder, name]): Promise<Organ> => {
  const own = piece(
    await readFile(path.join(assets, folder, `${name}.mhclo`), 'utf8'),
    await readFile(path.join(assets, folder, `${name}.obj`), 'utf8'),
    source,
    points,
  );
  return {
    name: label,
    extras: { label, tone },
    ...own,
    normals: normalsOf(own),
    open: new Float32Array(own.points.length / 3).fill(1),
  };
}))];
const bytes = await writeGlb(organs, credit);
await writeFile(path.join(target, 'person.glb'), bytes);
process.stdout.write(`person: ${organs.map(({ faces }) => faces.length / 3).join(' + ')} triangles, ${Math.round(bytes.length / 1024)} KB\n`);

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await [['skin', skinPhoto, 2048] as const, ...pieces.map(([tone,,,, photo, side]) => [tone, photo, side] as const)]
    .reduce(async (before, [tone, photo, side]) => {
      await before;
      const data = (await readFile(path.join(assets, photo))).toString('base64');
      const packed = await page.evaluate(async ([own, size]) => {
        const image = new Image();
        image.src = `data:image/png;base64,${own}`;
        await image.decode();
        const canvas = Object.assign(document.createElement('canvas'), {
          width: size, height: Math.round((size * image.height) / image.width),
        });
        const brush = canvas.getContext('2d')!;
        brush.imageSmoothingQuality = 'high';
        brush.drawImage(image, 0, 0, canvas.width, canvas.height);
        return canvas.toDataURL('image/webp', 0.84);
      }, [data, side] as const);
      const file = Buffer.from(packed.split(',')[1]!, 'base64');
      await writeFile(path.join(target, `person-${tone}.webp`), file);
      process.stdout.write(`person-${tone}.webp: ${Math.round(file.length / 1024)} KB\n`);
    }, Promise.resolve());
} finally {
  await browser.close();
}
const all = await Promise.all((await readdir(atlas)).filter((file) => file.endsWith('.obj'))
  .sort().map((file) => part(file.slice(0, -4))));
const list = bodyPlaces(all, { points: places, faces: flat });
await writeFile(path.join(root, 'seed/body-places.json'), `${JSON.stringify(list, null, 2)}\n`);
process.stdout.write(`${list.length} places\n`);
