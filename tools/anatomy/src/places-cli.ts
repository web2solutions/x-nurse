import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import { readHra } from './atlas-hra.ts';
import { readBodies } from './bodies.ts';
import bodyPlaces, { type Part } from './body-places.ts';
import { readPart } from './mesh.ts';
import { ofMen, womanOf } from './woman.ts';

/**
 * The organs of the woman by the names of the Foundational Model of Anatomy, looked up in the
 * Ontology Lookup Service of EMBL-EBI on 2026-12-25; the Human Reference Atlas has its own names.
 */
const concepts: readonly (readonly [RegExp, string, string])[] = [
  [/left_ovary/iu, 'left ovary', 'FMA7214'],
  [/uter|cornua/iu, 'uterus', 'FMA17558'],
  [/^VH_F_areola_R/u, 'right breast', 'FMA321496'],
  [/^VH_F_pubis_compact/u, 'pubis', 'FMA16595'],
];

/** Measures the places on both bodies and writes them to the seed under `root`. */
export default async function main(args: readonly string[], root: string): Promise<void> {
  const [atlas, men, women, reference] = args;
  if (!atlas || !men || !women || !reference) {
    throw new Error('Usage: bun run places <BodyParts3D OBJ files> <MakeHuman mesh and shapes> <MakeHuman shapes of a woman> <Human Reference Atlas GLB files>');
  }
  await MeshoptSimplifier.ready;
  const parts = await Promise.all((await readdir(atlas)).filter((file) => file.endsWith('.obj')).sort()
    .map(async (file): Promise<Part> => {
      const text = await readFile(path.join(atlas, file), 'utf8');
      return { ...readPart(file, text), concept: /Concept ID : (FMA\d+)/u.exec(text)?.[1] ?? '' };
    }));
  const bodies = await readBodies(parts, men, women);
  const real = (await Promise.all((await readdir(reference)).filter((file) => file.endsWith('.glb'))
    .map(async (file) => (
      readHra(new Uint8Array(await readFile(path.join(reference, file)))))))).flat();
  const { organs, shaped } = womanOf(
    bodies,
    parts.filter(({ name }) => /hip bone$/iu.test(name)).map(({ mesh }) => mesh),
    real,
  );
  const hers = organs.flatMap(({ name, mesh }): Part[] => {
    const known = concepts.find(([shape]) => shape.test(name) && !/tube/iu.test(name));
    return known ? [{
      file: '', name: known[1], concept: known[2], mesh,
    }] : [];
  });
  const places = bodyPlaces({
    men: { parts, skin: bodies.men.mesh },
    women: {
      parts: [
        ...parts.filter(({ name }) => !ofMen.test(name))
          .map((part) => ({ ...part, mesh: shaped(part.mesh) })),
        ...hers,
      ],
      skin: bodies.women.mesh,
    },
  });
  await writeFile(
    path.join(root, 'seed/body-places.json'),
    `${JSON.stringify(places, null, 2)}\n`,
  );
  process.stdout.write(`${places.length} places\n`);
}

if (import.meta.main) await main(process.argv.slice(2), path.resolve(import.meta.dir, '../../..'));
