/// <reference lib="dom" />
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium, type Browser } from '@playwright/test';
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import { bonesOf, readBodies, type Sex } from './bodies.ts';
import { writeGlb, type Organ } from './glb.ts';
import {
  beard, belly, coarse, hairsOf, type Growth,
} from './hairs.ts';
import { normalsOf, readPart } from './mesh.ts';
import {
  cornersOf, dressed, piece, type Cloth, type Person,
} from './person.ts';
import Shade from './shade.ts';

const credit = 'MakeHuman base mesh, targets, and system assets, CC0 1.0. Posed to the body of BodyParts3D, © The Database Center for Life Science, CC BY 4.0.';

/** The pieces tied to a body, with the photograph of each one and its side in pixels. */
type Piece = [
  tone: string, label: string, folder: string, name: string, photo: string, side: number,
];
const common: Piece[] = [
  ['eyes', 'Olhos', 'eyes/high-poly', 'high-poly', 'eyes/materials/brown_eye.png', 512],
  ['lash', 'Cílios', 'eyelashes/eyelashes01', 'eyelashes01', 'eyelashes/eyelashes01/eyelashes01.png', 512],
];
type Look = {
  skin: string;
  normal?: string;
  spec?: string;
  pieces: Piece[];
  cloth: Cloth;
  hairs: [string, Growth][];
};
const shorts = (low: number, high: number): Cloth => (x, y) => (
  Math.min(y - low, high - y, 0.34 - Math.abs(x)));
/** A band over the chest, in the height of the woman. */
const top: Cloth = (x, y, z) => {
  const [low, high] = z < -0.02 ? [0.5, 0.6] as const : [0.41, 0.69] as const;
  return Math.min(y - low, high - y, 0.27 - Math.abs(x));
};
const looks: Record<Sex, Look> = {
  men: {
    skin: 'skins/mindfront_skin_male_african_middleage/skin_male_african_middleage.png',
    normal: 'skins/mindfront_skin_male_african_middleage/skin_male_african_middleage_NRM.png',
    spec: 'skins/mindfront_skin_male_african_middleage/skin_male_african_middleage_SPEC.png',
    pieces: [...common,
      ['brow', 'Sobrancelhas', 'eyebrows/eyebrow001', 'eyebrow001', 'eyebrows/eyebrow001/eyebrow001.png', 512],
      ['hair', 'Cabelo', 'hair/short02', 'short02', 'hair/short02/short02_diffuse.png', 1024]],
    cloth: shorts(-0.4, 0.24),
    hairs: [['beard', beard]],
  },
  women: {
    skin: 'skins/young_caucasian_female/young_lightskinned_female_diffuse.png',
    pieces: [...common,
      ['brow', 'Sobrancelhas', 'eyebrows/eyebrow010', 'eyebrow010', 'eyebrows/eyebrow010/eyebrow010.png', 512],
      ['hair', 'Cabelo', 'hair/long01', 'long01', 'hair/long01/long01_diffuse.png', 1024]],
    cloth: (x, y, z) => Math.max(shorts(-0.42, 0.1)(x, y, z), top(x, y, z)),
    hairs: [['beard', coarse], ['belly', belly]],
  },
};

/** Writes the body with skin of one sex, and its photographs, under `root`. */
export default async function main(
  args: readonly string[],
  root: string,
  launch: () => Promise<Browser> = () => chromium.launch(),
): Promise<void> {
  const [atlas, base, women, assets, sex] = args;
  if (!atlas || !base || !women || !assets || (sex !== 'men' && sex !== 'women')) {
    throw new Error('Usage: bun run person <BodyParts3D OBJ files> <MakeHuman mesh and shapes> <MakeHuman shapes of a woman> <MakeHuman system assets> <men|women>');
  }
  const look = looks[sex];
  const target = path.join(root, 'apps/site/public/anatomia');
  await MeshoptSimplifier.ready;
  const parts = await Promise.all(bonesOf.map(async (file) => (
    readPart(`${file}.obj`, await readFile(path.join(atlas, `${file}.obj`), 'utf8')))));
  const body = (await readBodies(parts, base, women))[sex];
  const {
    source, points, carried, open: plain,
  } = body;
  const smooth = { ...body.smooth, points: [...body.smooth.points] };
  const cloth = dressed(smooth, carried, look.cloth);
  const whole = cornersOf(smooth.points, smooth.photo, smooth.corners);
  // The light of a corner is the one of its place, so a seam of the photograph does not show.
  const flat = Uint32Array.from(whole.faces, (corner) => whole.places[corner]!);
  const places = Float32Array.from(smooth.points);
  const ways = normalsOf({ points: places, faces: flat });
  const open = new Shade([{ points: places, faces: flat }]).of(places, ways, flat);
  const over = (values: Float32Array, size: number) => (
    Float32Array.from([...whole.places].flatMap((place) => (
      Array.from({ length: size }, (_, axis) => values[place * size + axis]!)))));
  const ease = (low: number, high: number, value: number): number => {
    const share = Math.max(0, Math.min(1, (value - low) / (high - low)));
    return share * share * (3 - 2 * share);
  };
  /** Where spots grow: the forehead, the cheeks, and the jaw; the middle of the chest; the back. */
  const spots = Float32Array.from({ length: plain.length / 3 }, (_, at) => {
    const [x, y, z] = [Math.abs(plain[at * 3]!), plain[at * 3 + 1]!, plain[at * 3 + 2]!];
    const eyes = ease(0.17, 0.27, Math.hypot(x - 0.335, (y - 7.3) * 1.2));
    const lips = ease(0.24, 0.32, Math.hypot(x * 0.8, (y - 6.62) * 1.7));
    const face = ease(0.55, 0.85, z) * ease(6.2, 6.4, y) * ease(8.05, 7.85, y) * eyes * lips
    * (0.5 + 0.5 * ease(0.2, 0.42, x));
    const chest = ease(0.45, 0.7, z) * ease(4.1, 4.6, y) * ease(5.75, 5.4, y) * ease(1.3, 0.5, x);
    const back = ease(0.1, -0.15, z) * ease(3.4, 4.2, y) * ease(6, 5.6, y) * ease(1.7, 1.2, x);
    return Math.max(face, chest, back);
  });
  /** The skin of the head, to find what part of it a piece of hair covers. */
  const scalp = [...new Set(body.smooth.corners.flatMap((face) => face.map(([place]) => place)))]
    .filter((place) => plain[place * 3 + 1]! > 7.3);
  const under = (own: Float32Array, at: number) => {
    let [best, least] = [0, Infinity];
    scalp.forEach((place) => {
      const far = [0, 1, 2].reduce((sum, axis) => (
        sum + (body.smooth.points[place * 3 + axis]! - own[at * 3 + axis]!) ** 2), 0);
      if (far < least) [best, least] = [place, far];
    });
    return plain.slice(best * 3, best * 3 + 3) as [number, number, number];
  };
  /** Where hair is lost first: the two sides of the forehead, and the crown. */
  const lossOf = (own: Float32Array): Float32Array => {
    const list = new Float32Array((own.length / 3) * 2);
    for (let at = 0; at < own.length / 3; at += 1) {
      const [x, y, z] = under(own, at);
      const side = Math.abs(x);
      const line = 0.8 + 0.42 * Math.exp(-((side / 0.27) ** 4)) + 0.6 * ease(0.56, 0.74, side);
      list[at * 2] = ease(line - 0.06, line + 0.16, z) * ease(7.3, 7.4, y);
      list[at * 2 + 1] = sex === 'men'
        ? ease(0.72, 0.15, Math.hypot(side, z - 0.12)) * ease(7.8, 8.05, y)
        : ease(0.4, 0.05, side) * ease(8, 8.2, y) * ease(-0.2, 0.1, z);
    }
    return list;
  };
  const reduced = ({ faces, points: own, photo }: Person, most: number): Uint32Array => {
    const { simplifyWithAttributes } = MeshoptSimplifier;
    const weights = [0.4, 0.4];
    const flags = ['ErrorAbsolute' as const];
    return simplifyWithAttributes(faces, own, 3, photo, 2, weights, null, 0, most, flags)[0];
  };
  const marks = over(spots, 1);
  const organs: Organ[] = [{
    name: 'Pele',
    extras: { label: 'Pele', tone: 'skin' },
    points: whole.points,
    photo: whole.photo,
    normals: over(ways, 3),
    open: over(open, 1),
    cloth: over(cloth, 1),
    marks: Float32Array.from([...marks].flatMap((share) => [share, 0])),
    faces: reduced(whole, 0.0004),
  }, ...await Promise.all(look.pieces.map(async ([tone, label, folder, name]): Promise<Organ> => {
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
      ...(tone === 'hair' ? { marks: lossOf(own.points) } : {}),
    };
  })), ...look.hairs.map(([tone, growth]): Organ => {
    const own = hairsOf(body, growth);
    return {
      name: 'Pelos', extras: { label: 'Pelos', tone }, ...own, open: new Float32Array(own.points.length / 3).fill(1),
    };
  })];
  const bytes = await writeGlb(organs, credit);
  const start = sex === 'women' ? 'women-person' : 'person';
  await writeFile(path.join(target, `${start}.glb`), bytes);
  process.stdout.write(`${start}: ${organs.map(({ faces }) => faces.length / 3).join(' + ')} triangles, ${Math.round(bytes.length / 1024)} KB\n`);

  const browser = await launch();
  try {
    const page = await browser.newPage();
    await [['skin', look.skin, 2048] as const, ...look.pieces.map(([tone,,,, photo, side]) => [tone, photo, side] as const)]
      .reduce(async (before, [tone, photo, side]) => {
        await before;
        const data = (await readFile(path.join(assets, photo))).toString('base64');
        const packed = await page.evaluate(async ([own, wide, quality]) => {
          const image = new Image();
          image.src = `data:image/png;base64,${own}`;
          await image.decode();
          const canvas = Object.assign(document.createElement('canvas'), {
            width: wide, height: Math.round((wide * image.height) / image.width),
          });
          const brush = canvas.getContext('2d')!;
          brush.imageSmoothingQuality = 'high';
          brush.drawImage(image, 0, 0, canvas.width, canvas.height);
          return canvas.toDataURL('image/webp', quality);
        }, [data, side, tone === 'skin' && look.normal ? 0.92 : 0.84] as const);
        const file = Buffer.from(packed.split(',')[1]!, 'base64');
        await writeFile(path.join(target, `${start}-${tone}.webp`), file);
        process.stdout.write(`${start}-${tone}.webp: ${Math.round(file.length / 1024)} KB\n`);
      }, Promise.resolve());
    if (look.normal && look.spec) {
      const writeMap = async (name: string, photo: string, invert: boolean) => {
        const data = (await readFile(path.join(assets, photo))).toString('base64');
        const packed = await page.evaluate(async ([own, flip]) => {
          const image = new Image();
          image.src = `data:image/png;base64,${own}`;
          await image.decode();
          const canvas = Object.assign(document.createElement('canvas'), {
            width: 2048, height: 2048,
          });
          const brush = canvas.getContext('2d')!;
          brush.drawImage(image, 0, 0, 2048, 2048);
          if (flip) {
            const pixels = brush.getImageData(0, 0, 2048, 2048);
            for (let at = 0; at < pixels.data.length; at += 4) {
              const light = 0.2126 * pixels.data[at]!
                + 0.7152 * pixels.data[at + 1]!
                + 0.0722 * pixels.data[at + 2]!;
              const rough = Math.round(255 - light);
              pixels.data[at] = rough;
              pixels.data[at + 1] = rough;
              pixels.data[at + 2] = rough;
            }
            brush.putImageData(pixels, 0, 0);
          }
          return canvas.toDataURL('image/webp', 0.92);
        }, [data, invert] as const);
        const file = Buffer.from(packed.split(',')[1]!, 'base64');
        await writeFile(path.join(target, `${start}-${name}.webp`), file);
        process.stdout.write(`${start}-${name}.webp: ${Math.round(file.length / 1024)} KB\n`);
      };
      await writeMap('skin-normal', look.normal, false);
      await writeMap('skin-rough', look.spec, true);
    }
  } finally {
    await browser.close();
  }
}

if (import.meta.main) await main(process.argv.slice(2), path.resolve(import.meta.dir, '../../..'));
