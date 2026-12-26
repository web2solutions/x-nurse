/// <reference lib="dom.iterable" />
import { expect, it, spyOn } from 'bun:test';
import path from 'node:path';
import * as THREE from 'three';
import { serveAtlasFrom } from '@x-nurse/ui/atlas-files';
// eslint-disable-next-line import/no-relative-packages -- the browser of every front-end test
import FrontEndCoverage from '../../test-coverage/front-end-coverage.ts';

it('the page draws one picture of each view, for a man and for a woman (005/AC-036.2, AC-036.5)', async () => {
  FrontEndCoverage.ensureDom();
  const folder = path.resolve(import.meta.dir, '../../../apps/site/public/anatomia');
  const file = (name: string) => Bun.file(path.join(folder, name));
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: ({ url }) => new Response(file(path.basename(new URL(url).pathname))),
  });
  // The runtime of the tests decodes no image and draws no pixel; `bun run pictures` does.
  const photos = spyOn(THREE.TextureLoader.prototype, 'loadAsync')
    .mockImplementation(async () => new THREE.Texture());
  const sizes: number[] = [];
  const image = spyOn(HTMLCanvasElement.prototype, 'toDataURL')
    .mockImplementation(function draw(this: HTMLCanvasElement) {
      sizes.push(this.width);
      return 'data:image/webp;base64,';
    });
  serveAtlasFrom(server.url.href);
  try {
    await import('./pictures-page.ts');
    const own = window as unknown as { pictures: () => Promise<[string, string][]> };
    const drawn = (await own.pictures()).map(([name]) => name);
    expect(new Set(drawn).size).toBe(drawn.length);
    // Every picture has its file on the site, and the ones of the skin are drawn from closer.
    expect(await Promise.all(drawn.map((name) => file(`${name}.webp`).exists())))
      .toEqual(drawn.map(() => true));
    drawn.forEach((name, at) => expect(sizes[at]).toBe(name.includes('pele-') ? 1200 : 600));
  } finally {
    serveAtlasFrom('/');
    image.mockRestore();
    photos.mockRestore();
    await server.stop(true);
  }
}, 60_000);
