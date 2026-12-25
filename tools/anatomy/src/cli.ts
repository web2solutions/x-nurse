import {
  mkdir, readdir, readFile, writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import bodyPlaces from './body-places.ts';
import { writeGlb, type Organ } from './glb.ts';
import { spinalCord, thyroid } from './drawn.ts';
import {
  ecorchePlace, opened, readEcorche, tendonsOf,
} from './ecorche.ts';
import outlines from './outline.ts';
import { chestRoom, hullsOf } from './hull.ts';
import {
  fibersOf, normalsOf, place, readPart, type Mesh,
} from './mesh.ts';
import Shade from './shade.ts';
import {
  lobeOf, placesOf, systems, unnamed, type Place,
} from './systems.ts';

const credit = 'BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International. Reduced and regrouped.';
/** The muscles come from another atlas, and their file keeps its license (decision 0043). */
const creditOfMuscles = 'Z-Anatomy, the open source atlas of anatomy, CC BY-SA 4.0, derived from BodyParts3D, © The Database Center for Life Science, CC BY-SA 2.1 Japan. Reduced and regrouped; this file is licensed under CC BY-SA 4.0.';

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

/** Reads the unpacked atlas and writes one file a system (005/FR-036, decision 0043). */
async function build(
  source: string,
  muscles: string,
  target: string,
  drawing: string,
  bodyPoints: string,
): Promise<void> {
  await MeshoptSimplifier.ready;
  await mkdir(target, { recursive: true });
  const files = (await readdir(source)).filter((file) => file.endsWith('.obj')).sort();
  const parts = await Promise.all(files
    .map(async (file) => {
      const text = await readFile(path.join(source, file), 'utf8');
      return { ...readPart(file, text), concept: /Concept ID : (\w+)/u.exec(text)?.[1] ?? '' };
    }));
  const wholes = new Map<string, Map<string, Whole>>(systems.map((system) => [system, new Map()]));
  const put = ({ system, ...named }: Place, mesh: Mesh) => {
    const own = wholes.get(system)!;
    const key = `${named.label}|${named.tone}`;
    const whole = own.get(key) ?? { place: named, meshes: [] };
    whole.meshes.push(mesh);
    own.set(key, whole);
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
  const skin = parts.find(({ name }) => name === 'Skin');
  if (!skin) throw new Error('The atlas has no skin.');
  const list = bodyPlaces(parts, skin.mesh);
  await writeFile(bodyPoints, `${JSON.stringify(list, null, 2)}\n`);
  process.stdout.write(`${list.length} places\n`);
  const figure = (await Promise.all(['muscles', 'skeleton', 'organs'].map(async (file) => (
    readEcorche(file, await readFile(path.join(muscles, `${file}.glb`)))
  )))).flat();
  figure.forEach((part) => {
    const named = ecorchePlace(part);
    if (!named) return;
    const covers = /abdominal oblique|transversus abdominis/iu.test(part.name);
    put({ system: 'muscular', ...named }, covers ? opened(part.mesh) : part.mesh);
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
      { place: { label: 'Corpo', tone: 'skin' }, meshes: [skin.mesh] },
      slack.skin!,
      new Shade([]),
    )]],
    ...[...wholes].map(([system, own]): [string, Organ[]] => {
      const shade = new Shade(taken(system));
      return [system, [...own.values()].map((whole) => joined(
        whole,
        ['Face', 'Olhos', 'Dentes'].includes(whole.place.label) ? slack.head! : slack[system]!,
        shade,
      ))];
    }),
  ];
  await written.reduce(async (before, [system, organs]) => {
    await before;
    const bytes = await writeGlb(organs, system === 'muscular' ? creditOfMuscles : credit);
    await writeFile(path.join(target, `${system}.glb`), bytes);
    const faces = organs.reduce((sum, organ) => sum + organ.faces.length / 3, 0);
    process.stdout.write(`${system}: ${organs.length} organs, ${faces} triangles, ${Math.round(bytes.length / 1024)} KB\n`);
  }, Promise.resolve());
  const drawn = outlines(
    written
      .flatMap(([system, organs]) => (system === 'muscular' ? organs : [])),
    trained,
  );
  const organs = Object.fromEntries(written.filter(([system]) => system !== 'skin')
    .map(([system, own]) => [system, [...new Set(own.map(({ extras }) => extras.label!))].sort((a, b) => a.localeCompare(b, 'pt-BR'))]));
  await writeFile(drawing, [
    '/** Written by `tools/anatomy` from the reduced atlas (decision 0043). Do not edit. */',
    "import type { BodySystem, Muscle } from './scene-layout';",
    '',
    '/** The training groups as they show from the front and from behind. */',
    `export const atlasOutline: Record<'front' | 'back', Partial<Record<Muscle, string>>> = ${literal(drawn)};`,
    '',
    '/** The names of what each system shows. */',
    `export const atlasOrgans: Record<BodySystem, readonly string[]> = ${literal(organs)};`,
    '',
  ].join('\n'));
  process.stdout.write(`Not shown: ${[...new Set(skipped)].filter(Boolean).sort().join('; ')}\n`);
}

const [source, muscles] = process.argv.slice(2);
if (!source || !muscles) {
  throw new Error('Usage: bun run build <folder of the BodyParts3D OBJ files> <folder of the Z-Anatomy GLB files>');
}
const root = path.resolve(import.meta.dir, '../../..');
await build(
  source,
  muscles,
  path.join(root, 'apps/site/public/anatomia'),
  path.join(root, 'packages/ui/src/atlas-outline.ts'),
  path.join(root, 'seed/body-places.json'),
);
