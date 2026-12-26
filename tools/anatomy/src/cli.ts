import {
  mkdir, readdir, readFile, writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import { readBodies, type Sex } from './bodies.ts';
import { readHra } from './atlas-hra.ts';
import { writeGlb, type Organ } from './glb.ts';
import { spinalCord, thyroid } from './drawn.ts';
import {
  ecorchePlace, opened, readEcorche, tendonsOf,
} from './ecorche.ts';
import { eyesOf, skinPart, underFace } from './head.ts';
import outlines from './outline.ts';
import { chestRoom, hullsOf } from './hull.ts';
import {
  fibersOf, normalsOf, place, readPart, type Mesh,
} from './mesh.ts';
import Shade from './shade.ts';
import {
  lobeOf, placesOf, systems, unnamed, type Place,
} from './systems.ts';
import { ofMen, womanOf } from './woman.ts';

const parts3d = 'BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International. ';
const reference = 'Organs of the woman: Human Reference Atlas, NIH HuBMAP, CC BY 4.0. ';
const skins = 'Skin: MakeHuman, CC0 1.0. ';
const changed = 'Reduced, regrouped, and shaped.';
/** The muscles come from another atlas, and their file keeps its license (decision 0051). */
const creditOfMuscles = 'Z-Anatomy, the open source atlas of anatomy, CC BY-SA 4.0, derived from BodyParts3D, © The Database Center for Life Science, CC BY-SA 2.1 Japan. Ears, lids, lips, nose, and eyes: MakeHuman, CC0 1.0. Reduced, regrouped, and shaped; this file is licensed under CC BY-SA 4.0.';

/** The training groups of `scene-layout.ts`. */
const trained = ['chest', 'back', 'shoulders', 'arms', 'core', 'glutes', 'legs'];

/** The most a surface may move when it is reduced, in units of the scene (0.001 is 0.54 mm). */
const slack: Record<string, number> = {
  skin: 0.0007,
  head: 0.0003,
  muscular: 0.0011,
  skeletal: 0.0011,
  cardiovascular: 0.0009,
  respiratory: 0.0012,
  digestive: 0.0012,
  urinary: 0.0008,
  nervous: 0.0012,
  endocrine: 0.0007,
  reproductive: 0.0007,
};

const reduce = ({ points, faces }: Mesh, most: number): Mesh => ({
  points,
  faces: MeshoptSimplifier.simplify(faces, points, 3, 0, most, ['ErrorAbsolute', 'Prune'])[0],
});

type Whole = { place: Omit<Place, 'system'>; meshes: Mesh[] };

const joined = (
  { place: { label, tone, group }, meshes }: Whole,
  most: number,
  shade: Shade,
): Organ => {
  const fibrous = tone === 'muscle' || tone === 'diaphragm';
  const [points, normals, fibers, faces] = [[], [], [], []] as number[][] as [number[], number[],
    number[], number[]];
  const push = (list: number[], values: ArrayLike<number>) => {
    for (let index = 0; index < values.length; index += 1) list.push(values[index]!);
  };
  meshes.forEach((mesh) => {
    const start = points.length / 3;
    const own = normalsOf(mesh);
    push(normals, own);
    if (fibrous) {
      const grain = fibersOf(mesh);
      tendonsOf(mesh, own).forEach((share, corner) => { grain[corner * 4 + 3] = share; });
      push(fibers, grain);
    }
    push(faces, reduce(mesh, most).faces.map((corner) => corner + start));
    push(points, mesh.points);
  });
  const own = {
    points: Float32Array.from(points),
    normals: Float32Array.from(normals),
    faces: Uint32Array.from(faces),
  };
  return {
    ...own,
    name: label,
    extras: { label, tone, ...(group ? { group } : {}) },
    open: shade.of(own.points, own.normals, own.faces),
    ...(fibrous ? { fibers: Float32Array.from(fibers) } : {}),
  };
};

/** The value as the source of a TypeScript constant. */
const literal = (value: unknown): string => JSON.stringify(value, null, 2)
  .replaceAll('"', "'").replace(/'(\w+)':/gu, '$1:').replace(/(['\]}])\n/gu, '$1,\n');

type Folders = {
  /** The OBJ files of BodyParts3D. */
  organs: string;
  /** The GLB files of Z-Anatomy. */
  muscles: string;
  /** The mesh, the weights, and the shapes of MakeHuman, for a man and for a woman. */
  men: string; women: string;
  /** The GLB files of the woman of the Human Reference Atlas. */
  reference: string;
};

/** The name of the files of each body. */
const files: Record<Sex, string> = { men: '', women: 'women-' };

/** Reads the unpacked atlases and writes one file a system (005/FR-036, decision 0051). */
async function build(folders: Folders, sex: Sex, target: string, drawing: string): Promise<void> {
  await MeshoptSimplifier.ready;
  await mkdir(target, { recursive: true });
  const listed = (await readdir(folders.organs)).filter((file) => file.endsWith('.obj')).sort();
  const atlas = await Promise.all(listed.map(async (file) => (
    readPart(file, await readFile(path.join(folders.organs, file), 'utf8')))));
  const bodies = await readBodies(atlas, folders.men, folders.women);
  const lay = underFace(bodies.men);
  const real = sex === 'women' ? (await Promise.all((await readdir(folders.reference))
    .filter((file) => file.endsWith('.glb')).map(async (file) => (
      readHra(new Uint8Array(await readFile(path.join(folders.reference, file)))))))).flat() : [];
  const woman = sex === 'women' ? womanOf(
    bodies,
    atlas.filter(({ name }) => /hip bone$/iu.test(name)).map(({ mesh }) => mesh),
    real,
  ) : null;
  const shaped = woman?.shaped ?? ((mesh: Mesh) => mesh);
  const parts = atlas.filter(({ name }) => !woman || !ofMen.test(name));
  const wholes = new Map<string, Map<string, Whole>>(systems.map((system) => [system, new Map()]));
  const put = ({ system, ...named }: Place, mesh: Mesh, own = false) => {
    const list = wholes.get(system)!;
    const key = `${named.label}|${named.tone}`;
    const whole = list.get(key) ?? { place: named, meshes: [] };
    const placed = own ? mesh : shaped(mesh);
    whole.meshes.push(woman && !own && system === 'muscular' ? woman.flat(placed) : placed);
    list.set(key, whole);
  };
  const lobes = new Map<string, number[]>();
  const skipped: string[] = [];
  parts.forEach(({ file, name: written, mesh }) => {
    const name = written || unnamed[file] || '';
    const places = placesOf(name);
    if (places.length === 0) skipped.push(name);
    // The muscles come whole from the other atlas, with the bones that show between them.
    places.filter(({ system }) => system !== 'muscular').forEach((named) => put(named, mesh));
    const lobe = lobeOf(name);
    if (lobe) {
      const own = lobes.get(lobe) ?? [];
      mesh.points.forEach((value) => own.push(value));
      lobes.set(lobe, own);
    }
  });
  const meshesOf = (shape: RegExp) => parts
    .filter(({ file, name }) => shape.test(name || unnamed[file] || '')).map(({ mesh }) => mesh);
  const chest = meshesOf(/intercostal muscle|\brib$|sternum|manubrium|(thoracic|first lumbar) vertebra|costal cartilage|wall of (left |right )?(atrium|ventricle)|wall of ventricle|descending (thoracic )?aorta|^esophagus$|^trachea$/iu).map(({ points }) => points);
  const diaphragm = meshesOf(/^diaphragm$/iu).map(({ points }) => points);
  ['left', 'right'].forEach((side) => {
    const own = [...lobes]
      .filter(([key]) => key.startsWith(side)).sort(([x], [y]) => x.localeCompare(y))
      .map(([, points]) => points);
    const [x, , z] = place(side === 'left' ? 78 : -72, -92, 0);
    hullsOf(
      own,
      { reach: 0.12, back: 0.05, cell: 0.0095 },
      chestRoom(chest, diaphragm, [x, z], 0.008, place(0, 0, 1292)[1]),
    )
      .forEach((mesh) => put({ system: 'respiratory', label: 'Pulmões', tone: 'lung' }, mesh));
  });
  const figure = (await Promise.all(['muscles', 'skeleton', 'organs'].map(async (file) => (
    readEcorche(file, await readFile(path.join(folders.muscles, `${file}.glb`)))
  )))).flat();
  figure.forEach((part) => {
    const named = ecorchePlace(part);
    // The eyes and the nose come with the face.
    if (!named || named.label === 'Olhos' || /alar cartilage|nasal sept/iu.test(part.name)) return;
    const covers = /abdominal oblique|transversus abdominis/iu.test(part.name);
    put({ system: 'muscular', ...named }, lay(covers ? opened(part.mesh) : part.mesh));
  });
  const face = (label: string, tone: string, mesh: Mesh) => put({
    system: 'muscular', label, tone, group: 'other',
  }, mesh, true);
  face('Orelhas', 'ear', skinPart(bodies[sex], 'ear'));
  face('Lábios', 'lip', skinPart(bodies[sex], 'lip'));
  face('Pálpebras', 'lid', skinPart(bodies[sex], 'lid'));
  face('Nariz', 'nose', skinPart(bodies[sex], 'nose'));
  eyesOf(bodies[sex]).forEach(({ tone, mesh }) => face('Olhos', tone, mesh));
  // The breast lies on the muscles of the chest, so the whole body shows it too.
  if (woman) face('Mamas', 'breast', skinPart(bodies.women, 'breast'));
  woman?.organs.forEach(({ place: own, mesh }) => {
    put(own, mesh, true);
    if (own.label === 'Ovários') put({ ...own, system: 'endocrine' }, mesh, true);
  });
  put({ system: 'endocrine', label: 'Tireoide', tone: 'thyroid' }, thyroid());
  put(
    { system: 'nervous', label: 'Medula espinhal', tone: 'stem' },
    spinalCord(meshesOf(/^intervertebral disk/iu)),
  );
  const taken = (system: string) => [...(wholes.get(system)?.values() ?? [])]
    .flatMap(({ meshes }) => meshes);
  const written: [string, Organ[]][] = [
    ['skin', [joined(
      { place: { label: 'Corpo', tone: 'skin' }, meshes: [bodies[sex].mesh] },
      slack.skin!,
      new Shade([]),
    )]],
    ...[...wholes].map(([system, own]): [string, Organ[]] => {
      const shade = new Shade(taken(system));
      return [system, [...own.values()].map((whole) => joined(
        whole,
        ['Face', 'Olhos', 'Dentes', 'Orelhas', 'Lábios', 'Pálpebras', 'Nariz', 'Mamas'].includes(whole.place.label) ? slack.head! : slack[system]!,
        shade,
      ))];
    }),
  ];
  await written.reduce(async (before, [system, organs]) => {
    await before;
    const bytes = await writeGlb(organs, system === 'muscular'
      ? `${creditOfMuscles}${woman ? ` ${reference.trim()}` : ''}`
      : `${system === 'skin' ? '' : parts3d}${woman && system !== 'skin' ? reference : ''}${skins}${changed}`);
    await writeFile(path.join(target, `${files[sex]}${system}.glb`), bytes);
    const faces = organs.reduce((sum, organ) => sum + organ.faces.length / 3, 0);
    process.stdout.write(`${system}: ${organs.length} organs, ${faces} triangles, ${Math.round(bytes.length / 1024)} KB\n`);
  }, Promise.resolve());
  const organs = Object.fromEntries(written.filter(([system]) => system !== 'skin')
    .map(([system, own]) => [system, [...new Set(own.map(({ extras }) => extras.label!))].sort((a, b) => a.localeCompare(b, 'pt-BR'))]));
  const muscular = written.flatMap(([system, own]) => (system === 'muscular' ? own : []));
  await writeFile(path.join(drawing, `atlas-${sex}.ts`), [
    '/** Written by `tools/anatomy` from the reduced atlas (decision 0051). Do not edit. */',
    `import type { BodySystem${woman ? '' : ', Muscle'} } from './scene-layout';`,
    '',
    ...woman ? [] : [
      '/** The training groups as they show from the front and from behind. */',
      `export const atlasOutline: Record<'front' | 'back', Partial<Record<Muscle, string>>> = ${literal(outlines(muscular, trained))};`,
      '',
    ],
    `/** The names of what each system of the ${woman ? 'woman' : 'man'} shows. */`,
    `${woman ? '' : 'export '}const organsOf${woman ? 'Women' : 'Men'}: Record<BodySystem, readonly string[]> = ${literal(organs)};`,
    '',
    ...woman ? ['export default organsOfWomen;', ''] : [],
  ].join('\n'));
  process.stdout.write(`Not shown: ${[...new Set(skipped)].filter(Boolean).sort().join('; ')}\n`);
}

/** Writes the files of one body under `root`, from the folders the command line names. */
export default async function main(args: readonly string[], root: string): Promise<void> {
  const [organs, muscles, men, women, atlasOfWoman, sex] = args;
  if (!organs || !muscles || !men || !women || !atlasOfWoman || (sex !== 'men' && sex !== 'women')) {
    throw new Error('Usage: bun run build <BodyParts3D OBJ files> <Z-Anatomy GLB files> <MakeHuman mesh and shapes> <MakeHuman shapes of a woman> <Human Reference Atlas GLB files> <men|women>');
  }
  await build(
    {
      organs, muscles, men, women, reference: atlasOfWoman,
    },
    sex,
    path.join(root, 'apps/site/public/anatomia'),
    path.join(root, 'packages/ui/src'),
  );
}

if (import.meta.main) await main(process.argv.slice(2), path.resolve(import.meta.dir, '../../..'));
