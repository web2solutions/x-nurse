import {
  afterAll, beforeAll, describe, expect, it, spyOn,
} from 'bun:test';
import type { Browser } from '@playwright/test';
import {
  mkdir, mkdtemp, readdir, readFile, rm, writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import writeSmallBody from '../small-body.ts';
import type { BodyPlace } from './body-places.ts';
import build from './cli.ts';
import person from './person-cli.ts';
import pictures from './pictures.ts';
import places from './places-cli.ts';

type Written = {
  asset: { copyright: string };
  nodes: { name: string; extras: { label: string; tone: string; group?: string } }[];
  accessors: { count: number; min?: number[]; max?: number[] }[];
};

describe('the commands of the atlas, on a small body (decision 0051)', () => {
  let root = '';
  let folders: Awaited<ReturnType<typeof writeSmallBody>>;
  const quiet = spyOn(process.stdout, 'write').mockImplementation(() => true);
  const anatomy = () => path.join(root, 'apps/site/public/anatomia');
  const read = async (file: string): Promise<Written> => {
    const bytes = new Uint8Array(await readFile(path.join(anatomy(), file)));
    const long = new DataView(bytes.buffer, bytes.byteOffset).getUint32(12, true);
    return JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + long))) as Written;
  };
  const labels = async (file: string) => (
    new Set((await read(file)).nodes.map(({ extras }) => extras.label)));

  beforeAll(async () => {
    root = await mkdtemp(path.join(os.tmpdir(), 'x-nurse-small-body-'));
    folders = await writeSmallBody(path.join(root, 'sources'));
    await Promise.all(['packages/ui/src', 'seed', 'apps/site/public/anatomia'].map((folder) => (
      mkdir(path.join(root, folder), { recursive: true }))));
  });
  afterAll(async () => {
    quiet.mockRestore();
    await rm(root, { recursive: true });
  });

  it('say what they need when a folder is missing', async () => {
    await expect(build([], root)).rejects.toThrow('Usage: bun run build');
    await expect(places([], root)).rejects.toThrow('Usage: bun run places');
    await expect(person([], root)).rejects.toThrow('Usage: bun run person');
  });

  it('build one file a system for a man, with his organs and the credit (005/AC-036.1)', async () => {
    const {
      atlas, muscles, men, women, reference,
    } = folders;
    await build([atlas, muscles, men, women, reference, 'men'], root);
    expect((await readdir(anatomy())).sort()).toEqual([
      'cardiovascular.glb', 'digestive.glb', 'endocrine.glb', 'muscular.glb', 'nervous.glb',
      'reproductive.glb', 'respiratory.glb', 'skeletal.glb', 'skin.glb', 'urinary.glb',
    ]);
    expect(await labels('reproductive.glb')).toContain('Próstata');
    expect(await labels('respiratory.glb')).toContain('Pulmões');
    expect(await labels('nervous.glb')).toContain('Medula espinhal');
    const figure = await read('muscular.glb');
    const shown = new Set(figure.nodes.map(({ extras }) => extras.label));
    ['Peitoral maior', 'Ossos', 'Dentes', 'Orelhas', 'Lábios', 'Pálpebras', 'Nariz', 'Olhos']
      .forEach((label) => expect(shown).toContain(label));
    expect(shown).not.toContain('Mamas');
    // The muscles keep the licence of their atlas; the other files have their own credit.
    expect(figure.asset.copyright).toContain('CC BY-SA 4.0');
    expect((await read('skeletal.glb')).asset.copyright).toContain('BodyParts3D');
    const drawing = await readFile(path.join(root, 'packages/ui/src/atlas-men.ts'), 'utf8');
    ['chest', 'core', 'legs', 'back', 'glutes'].forEach((group) => (
      expect(drawing).toMatch(new RegExp(`${group}: 'M[\\d. ]+L`, 'u'))));
    expect(drawing).toContain("'Próstata'");
  }, 60_000);

  it('build a woman with her own organs, and none of his (005/AC-036.4)', async () => {
    const {
      atlas, muscles, men, women, reference,
    } = folders;
    await build([atlas, muscles, men, women, reference, 'women'], root);
    const organs = await labels('women-reproductive.glb');
    ['Útero', 'Colo do útero', 'Ovários', 'Tubas uterinas', 'Gordura da mama', 'Lobos da mama']
      .forEach((label) => expect(organs).toContain(label));
    expect(organs).not.toContain('Próstata');
    expect(await labels('women-endocrine.glb')).toContain('Ovários');
    expect(await labels('women-muscular.glb')).toContain('Mamas');
    expect((await read('women-reproductive.glb')).asset.copyright).toContain('Human Reference Atlas');
    const names = await readFile(path.join(root, 'packages/ui/src/atlas-women.ts'), 'utf8');
    expect(names).toContain('export default organsOfWomen;');
    expect(names).not.toContain('atlasOutline');
  }, 60_000);

  it('measure every place on the skin, on each body that has the organ (023/FR-019, AC-022.4)', async () => {
    const {
      atlas, men, women, reference,
    } = folders;
    await places([atlas, men, women, reference], root);
    const list = JSON.parse(await readFile(path.join(root, 'seed/body-places.json'), 'utf8')) as BodyPlace[];
    const of = (slug: string) => list.find((place) => place.slug === slug)!;
    const real = JSON.parse(await readFile(path.join(import.meta.dir, '../../../seed/body-places.json'), 'utf8')) as BodyPlace[];
    expect(list.map(({ slug }) => slug)).toEqual(real.map(({ slug }) => slug));
    expect([of('prostata').men === null, of('prostata').women]).toEqual([false, null]);
    expect([of('utero').men, of('utero').women?.concepts]).toEqual([null, ['FMA17558']]);
    // The back is behind, and the crown is over the face.
    expect(of('costas').men!.z).toBeLessThan(0);
    expect(of('peito').men!.z).toBeGreaterThan(0);
    expect(of('topo-da-cabeca').women!.y).toBeGreaterThan(of('rosto').women!.y);
  }, 60_000);

  it('dress a body with skin, its hair, and its photographs (023/FR-023)', async () => {
    const {
      atlas, men, women, assets,
    } = folders;
    const sizes: number[] = [];
    const kept = { document: globalThis.document, Image: globalThis.Image };
    Object.assign(globalThis, {
      Image: function Photo() { return { width: 100, height: 50, decode: async () => undefined }; },
      document: {
        createElement: () => ({
          getContext: () => ({
            drawImage: (_: unknown, _x: number, _y: number, wide: number, tall: number) => {
              sizes.push(wide, tall);
            },
            getImageData: (_x: number, _y: number, wide: number, tall: number) => ({
              data: new Uint8ClampedArray(wide * tall * 4),
            }),
            putImageData: () => undefined,
          }),
          toDataURL: () => `data:image/webp;base64,${btoa('webp')}`,
        }),
      },
    });
    let closed = 0;
    // The page of the browser only draws the photographs; the test runs the same code here.
    const browser = {
      newPage: async () => ({
        evaluate: async (run: (own: unknown) => unknown, own: unknown) => run(own),
      }),
      close: async () => { closed += 1; },
    } as unknown as Browser;
    try {
      await person([atlas, men, women, assets, 'men'], root, async () => browser);
      await person([atlas, men, women, assets, 'women'], root, async () => browser);
    } finally {
      Object.assign(globalThis, kept);
    }
    const tones = async (file: string) => (await read(file)).nodes.map(({ extras }) => extras.tone);
    expect(await tones('person.glb')).toEqual(['skin', 'eyes', 'lash', 'brow', 'hair', 'beard']);
    expect(await tones('women-person.glb')).toEqual(['skin', 'eyes', 'lash', 'brow', 'hair', 'beard', 'belly']);
    expect(await readFile(path.join(anatomy(), 'women-person-hair.webp'), 'utf8')).toBe('webp');
    // The photograph keeps its shape.
    expect(sizes.slice(0, 2)).toEqual([2048, 1024]);
    expect(closed).toBe(2);
  }, 60_000);

  it('save the pictures that the page draws from the files of the site', async () => {
    await writeFile(path.join(anatomy(), 'one.glb'), 'atlas');
    const seen: string[] = [];
    const kept = globalThis.window;
    let closed = false;
    const failed = spyOn(process.stderr, 'write').mockImplementation(() => true);
    const browser = {
      newPage: async () => ({
        on: (_: string, tell: (error: Error) => void) => tell(new Error('drawn late')),
        goto: async (href: string) => {
          const text = async (at: string) => (await fetch(new URL(at, href))).text();
          seen.push(await text('/'), await text('/anatomia/one.glb'), await text('/pictures-page.js'));
        },
        waitForFunction: async (ready: () => boolean) => { expect(ready()).toBe(true); },
        evaluate: async (run: () => unknown) => run(),
      }),
      close: async () => { closed = true; },
    } as unknown as Browser;
    Object.assign(globalThis, { window: { pictures: async () => [['frente', `data:image/webp;base64,${btoa('body')}`]] } });
    try {
      await pictures(root, async () => browser);
      expect(failed).toHaveBeenCalledWith('drawn late\n');
    } finally {
      Object.assign(globalThis, { window: kept });
      failed.mockRestore();
    }
    expect(seen[0]).toContain('/pictures-page.js');
    expect(seen[1]).toBe('atlas');
    expect(seen[2]).toContain('pictures');
    expect(await readFile(path.join(anatomy(), 'frente.webp'), 'utf8')).toBe('body');
    expect(closed).toBe(true);
  }, 60_000);
});
