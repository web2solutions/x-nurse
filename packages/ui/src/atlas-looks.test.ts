import {
  afterAll, beforeAll, describe, expect, it, spyOn,
} from 'bun:test';
import { statSync } from 'node:fs';
import * as THREE from 'three';
import { serveAtlasFrom } from './atlas-files';
import AtlasFigure from './components/UI/scenes/atlas-figure';

const folder = `${import.meta.dir}/../../../apps/site/public/anatomia`;
const visible = (figure: AtlasFigure): THREE.Mesh[] => {
  const found: THREE.Mesh[] = [];
  figure.object.traverseVisible((object) => {
    if (object instanceof THREE.Mesh) found.push(object);
  });
  return found;
};
const tones = (figure: AtlasFigure) => (
  visible(figure).map(({ userData }) => userData.tone as string).sort());
const standard = THREE.ShaderLib.physical!;
type Shader = Parameters<THREE.Material['onBeforeCompile']>[0];
/** The program a material asks for, made from the one of three.js. */
const compiled = (material: THREE.Material): Shader => {
  const shader = {
    uniforms: {}, vertexShader: standard.vertexShader, fragmentShader: standard.fragmentShader,
  } as Shader;
  material.onBeforeCompile(shader, null as never);
  return shader;
};

describe('the body with skin, for the effects seen from outside (005/AC-036.5, 023/AC-023.1)', () => {
  let server: ReturnType<typeof Bun.serve>;
  const photos = spyOn(THREE.TextureLoader.prototype, 'loadAsync');
  beforeAll(() => {
    globalThis.ProgressEvent ??= Event as unknown as typeof ProgressEvent;
    // The runtime of the tests has no image decoder; the browser suite checks the files.
    photos.mockImplementation(async () => new THREE.Texture());
    server = Bun.serve({
      hostname: '127.0.0.1',
      port: 0,
      fetch: ({ url }) => new Response(Bun.file(`${folder}/${new URL(url).pathname.split('/').at(-1)}`)),
    });
    serveAtlasFrom(server.url.href);
  });
  afterAll(async () => {
    photos.mockRestore();
    serveAtlasFrom('/');
    await server.stop(true);
  });

  it('takes the place of the anatomical model, and gives it back', async () => {
    const figure = new AtlasFigure('#34d399');
    await figure.focus(null);
    const model = visible(figure).length;
    await figure.focus(null, 'men', ['hairline']);
    expect(tones(figure)).toEqual(['brow', 'eyes', 'hair', 'lash', 'skin']);
    await figure.focus(null, 'women', ['spots']);
    expect(tones(figure)).toEqual(['brow', 'eyes', 'hair', 'lash', 'skin']);
    await figure.focus(null);
    expect(visible(figure)).toHaveLength(model);
    figure.dispose();
  });

  it('reads the normal and the roughness of the man, and does not bump the photograph', async () => {
    const figure = new AtlasFigure('#34d399');
    await figure.focus(null, 'men', ['skin']);
    const skin = visible(figure).find(({ userData }) => userData.tone === 'skin')!;
    const material = skin.material as THREE.MeshPhysicalMaterial;
    expect(material.normalMap).toBeTruthy();
    expect(material.roughnessMap).toBeTruthy();
    expect(material.bumpMap).toBeNull();
    figure.dispose();
  });

  it('keeps the published skin maps of the man at 2048 pixels', async () => {
    const side = (name: string) => {
      const file = statSync(`${folder}/${name}`);
      expect(file.size).toBeGreaterThan(0);
      return Bun.file(`${folder}/${name}`).arrayBuffer().then((buffer) => {
        const view = new DataView(buffer);
        const tag = String.fromCharCode(
          view.getUint8(12),
          view.getUint8(13),
          view.getUint8(14),
          view.getUint8(15),
        );
        if (tag === 'VP8X') {
          const wide = 1 + view.getUint8(24) + view.getUint8(25) * 256
            + view.getUint8(26) * 65536;
          const tall = 1 + view.getUint8(27) + view.getUint8(28) * 256
            + view.getUint8(29) * 65536;
          return [wide, tall];
        }
        // A simple VP8 frame stores the size after the start code, 14 bits each.
        const wide = view.getUint8(26) + (view.getUint8(27) % 64) * 256;
        const tall = view.getUint8(28) + (view.getUint8(29) % 64) * 256;
        return [wide, tall];
      });
    };
    expect(await side('person-skin.webp')).toEqual([2048, 2048]);
    expect(await side('person-skin-normal.webp')).toEqual([2048, 2048]);
    expect(await side('person-skin-rough.webp')).toEqual([2048, 2048]);
  });

  it('grows coarse hair only for the collateral that is hair', async () => {
    const figure = new AtlasFigure('#34d399');
    await figure.focus(null, 'women', ['hair']);
    expect(tones(figure)).toContain('beard');
    await figure.focus(null, 'women', ['crown']);
    expect(tones(figure)).not.toContain('beard');
    figure.dispose();
  });

  it('carries the look to the skin little by little, and takes it away', async () => {
    const figure = new AtlasFigure('#34d399');
    await figure.focus(null, 'men', ['spots']);
    const skin = visible(figure).find(({ userData }) => userData.tone === 'skin')!;
    const { uSpots } = compiled(skin.material as THREE.Material).uniforms;
    expect(uSpots!.value).toBe(0);
    figure.step(1);
    const first = uSpots!.value as number;
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThan(1);
    Array.from({ length: 30 }).forEach(() => figure.step(1));
    expect(uSpots!.value).toBeCloseTo(1, 3);
    await figure.focus(null);
    Array.from({ length: 30 }).forEach(() => figure.step(1));
    expect(uSpots!.value).toBeCloseTo(0, 3);
    figure.dispose();
  });

  it('keeps the last choice, and leaves nothing behind after it is gone', async () => {
    const figure = new AtlasFigure('#34d399');
    await Promise.all([figure.focus(null, 'men', ['crown']), figure.focus('urinary')]);
    expect(tones(figure)).not.toContain('hair');
    figure.dispose();
    const gone = new AtlasFigure('#34d399');
    const late = gone.focus(null, 'men', ['crown']);
    gone.dispose();
    await late;
    expect(visible(gone)).toEqual([]);
  });

  it('asks again for a photograph that did not arrive', async () => {
    // An address of its own, because each photograph is read once a visit.
    photos.mockImplementationOnce(async () => { throw new Error('offline'); });
    const { dressPerson, lookUniforms } = await import('./components/UI/scenes/atlas-person');
    const person = new THREE.Group();
    const mesh = new THREE.Mesh();
    mesh.userData.tone = 'skin';
    person.add(mesh);
    await expect(dressPerson(person, 'nobody', lookUniforms())).rejects.toThrow('offline');
    const [material] = await dressPerson(person, 'nobody', lookUniforms());
    expect(mesh.material).toBe(material as never);
  });
});

describe('the programs of the body (005/FR-036)', () => {
  it('change the ones of three.js at every place they name', async () => {
    const server = Bun.serve({
      hostname: '127.0.0.1',
      port: 0,
      fetch: ({ url }) => new Response(Bun.file(`${folder}/${new URL(url).pathname.split('/').at(-1)}`)),
    });
    const photos = spyOn(THREE.TextureLoader.prototype, 'loadAsync').mockImplementation(async () => new THREE.Texture());
    serveAtlasFrom(server.url.href);
    const figure = new AtlasFigure('#34d399');
    await figure.focus(null);
    const model = visible(figure);
    await figure.focus(null, 'men', ['hairline']);
    const programs = new Map([...model, ...visible(figure)]
      .map(({ material }) => material as THREE.Material)
      .filter((material) => material instanceof THREE.MeshPhysicalMaterial)
      .map((material) => [material.customProgramCacheKey(), compiled(material)] as const));
    const skin = programs.get('atlas-person-skin-maps') ?? programs.get('atlas-person-skin')!;
    ['uniform float uSpots', 'float cloth =', 'personBump(-vViewPosition', 'material.sheenColor *= 1.0 - cloth']
      .forEach((part) => expect(skin.fragmentShader).toContain(part));
    expect(skin.vertexShader).toContain('vOwn = position * 2.0;');
    const hair = programs.get('atlas-person-hair')!;
    expect(hair.fragmentShader).toContain('if (strand < lost) discard;');
    expect(hair.vertexShader).toContain('vHigh = position.y * 2.0;');
    // A muscle has the run of its fibers; a bone has only its grain.
    const muscle = programs.get('atlas-true-38-false')!;
    expect(muscle.vertexShader).toContain('attribute vec4 _fiber;');
    expect(muscle.fragmentShader).toContain('float strand =');
    const bone = programs.get('atlas-false-26-false')!;
    expect(bone.vertexShader).not.toContain('_fiber');
    expect(bone.fragmentShader).toContain('normal = atlasBump(-vViewPosition');
    figure.dispose();
    photos.mockRestore();
    serveAtlasFrom('/');
    await server.stop(true);
  });
});
