import {
  afterAll, beforeAll, describe, expect, it,
} from 'bun:test';
import { statSync } from 'node:fs';
import * as THREE from 'three';
import { serveAtlasFrom } from './atlas-files';
import atlasOrgans from './atlas-organs';
import AtlasFigure from './components/UI/scenes/atlas-figure';
import { bodySystems, muscles } from './scene-layout';

const folder = `${import.meta.dir}/../../../apps/site/public/anatomia`;
const shown = (figure: AtlasFigure): THREE.Mesh[] => {
  const found: THREE.Mesh[] = [];
  figure.object.traverseVisible((object) => {
    if (object instanceof THREE.Mesh && object.userData.label !== 'Corpo') found.push(object);
  });
  return found;
};
const labels = (figure: AtlasFigure) => (
  new Set(shown(figure).map(({ userData }) => userData.label as string)));

describe('the atlas body (005/FR-036, decision 0043)', () => {
  let server: ReturnType<typeof Bun.serve>;
  beforeAll(() => {
    // The runtime of the tests has no progress events; the browser does.
    globalThis.ProgressEvent ??= Event as unknown as typeof ProgressEvent;
    server = Bun.serve({
      hostname: '127.0.0.1',
      port: 0,
      fetch: ({ url }) => new Response(Bun.file(`${folder}/${new URL(url).pathname.split('/').at(-1)}`), {
        headers: { 'access-control-allow-origin': '*' },
      }),
    });
  });
  afterAll(async () => {
    serveAtlasFrom('/');
    await server.stop(true);
  });

  it('is an anatomical model at rest: muscles and bones, and no person (005/AC-036.3)', async () => {
    serveAtlasFrom(server.url.href);
    const figure = new AtlasFigure('#2dd4bf');
    await figure.focus(null);
    expect([...labels(figure)].sort()).toEqual([...atlasOrgans.men.muscular].sort());
    figure.dispose();
  });

  it('leaves nothing behind when a file does not arrive, and asks for it again', async () => {
    serveAtlasFrom('http://127.0.0.1:1/');
    const figure = new AtlasFigure('#34d399');
    await expect(figure.focus('digestive')).rejects.toThrow();
    expect(shown(figure)).toEqual([]);
    serveAtlasFrom(server.url.href);
    await figure.focus('digestive');
    expect(shown(figure).length).toBeGreaterThan(0);
    figure.dispose();
  });

  it('shows one system at a time, with the organs its text names (AC-036.1)', async () => {
    const figure = new AtlasFigure('#34d399');
    const inner = bodySystems.filter((system) => system !== 'muscular');
    const each = (['men', 'women'] as const).flatMap((sex) => inner.map((system) => ({ sex, system })));
    await each.reduce(async (before, { sex, system }) => {
      await before;
      await figure.focus(system, sex);
      expect([...labels(figure)].sort()).toEqual([...atlasOrgans[sex][system]].sort());
    }, Promise.resolve());
    // The whole body is the figure of muscles, which carries its own bones, teeth, and eyes.
    await figure.focus(null);
    atlasOrgans.men.muscular.forEach((label) => expect(labels(figure)).toContain(label));
    figure.dispose();
  });

  it('keeps the last choice when an older one arrives late', async () => {
    const figure = new AtlasFigure('#34d399');
    await Promise.all([figure.focus('nervous'), figure.focus('urinary')]);
    expect(labels(figure)).toEqual(new Set(atlasOrgans.men.urinary));
    figure.dispose();
  });

  it('lights every training group, and only the chosen one', async () => {
    const figure = new AtlasFigure('#34d399');
    await figure.focus(null);
    const glow = (index: number) => {
      const mesh = shown(figure).find(({ userData }) => userData.muscle === index)!;
      return (mesh.material as THREE.MeshPhysicalMaterial).emissive.getHex();
    };
    muscles.forEach((muscle, index) => {
      figure.step(1, muscle);
      expect(muscles.filter((_, other) => glow(other) > 0)).toEqual([muscles[index]!]);
    });
    figure.dispose();
  });

  it('keeps each file small enough for a phone', () => {
    // The muscles open first and hold the whole figure; the other systems arrive when asked for.
    ['', 'women-'].forEach((start) => [...bodySystems, 'skin', 'person'].forEach((name) => {
      expect(statSync(`${folder}/${start}${name}.glb`).size)
        .toBeLessThan(name === 'muscular' ? 2_800_000 : 720_000);
    }));
  });
});
