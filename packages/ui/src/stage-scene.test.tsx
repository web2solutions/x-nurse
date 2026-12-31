import {
  describe, expect, spyOn, test,
} from 'bun:test';
import * as THREE from 'three';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import StageScene from './components/UI/scenes/stage-scene';
import type { BodyPlace, SceneSpec } from './scene-layout';

const place = (slug: string, system: BodyPlace['system'] = null): BodyPlace => ({
  slug, name: slug, system, men: { x: 0.1, y: 0.8, z: 0.2 }, women: { x: 0.1, y: 0.6, z: 0.2 },
});
const specs: SceneSpec[] = [
  { kind: 'chain', colors: ['#22d3ee', '#f59e0b', '#a78bfa'] },
  { kind: 'curtain', strands: [['#22d3ee', '#38bdf8'], ['#f59e0b']] },
  {
    kind: 'domains',
    figures: [
      { kind: 'peptide', color: '#22d3ee' },
      { kind: 'food', color: '#f59e0b' },
    ],
  },
  {
    kind: 'wall',
    figures: [
      {
        kind: 'ampoule', color: '#22d3ee', low: 0.2, high: 0.8,
      },
      { kind: 'jar', color: '#f59e0b', pills: 4 },
      {
        kind: 'signals', color: '#a78bfa', places: [place('head'), null], lit: 0,
      },
      {
        kind: 'dial', color: '#38bdf8', low: [0.2, 0.4], high: [0.5, 0.7], hour: 8,
      },
      {
        kind: 'tower',
        color: '#22d3ee',
        floors: [{ color: '#22d3ee', on: true }, { color: '#f59e0b', on: false }],
        height: 0.6,
      },
      {
        kind: 'plate', color: '#f59e0b', protein: 0.3, carbohydrate: 0.4, fat: 0.3,
      },
      { kind: 'bar', color: '#a78bfa', plates: ['#22d3ee', '#f59e0b'] },
      {
        kind: 'body', color: '#38bdf8', lit: 'chest', also: ['arms'],
      },
    ],
  },
  {
    kind: 'body', color: '#38bdf8', muscles: ['chest', 'arms'], also: ['core'],
  },
  { kind: 'signals', color: '#2dd4bf', places: [place('heart', 'cardiovascular'), place('pelvis'), null] },
  {
    kind: 'signals', color: '#2dd4bf', places: [place('waist')], alone: true,
  },
  { kind: 'pour', pills: [{ color: '#22d3ee', size: 1 }, { color: '#f59e0b', size: 1.2 }] },
  {
    kind: 'effects',
    color: '#2dd4bf',
    places: [place('rosto'), null],
    labels: ['Pele', 'Sono'],
  },
  {
    kind: 'timeline',
    color: '#f59e0b',
    stations: [
      { label: 'poucos dias', text: 'O apetite baixa.' },
      { label: '2–4 semanas', text: 'O peso começa a cair.' },
    ],
  },
];

function hostBox(): HTMLDivElement {
  const host = document.createElement('div');
  document.body.append(host);
  return host;
}

function pointer(
  canvas: HTMLCanvasElement,
  type: string,
  x: number,
  y: number,
  extra: PointerEventInit = {},
): void {
  canvas.dispatchEvent(new PointerEvent(type, {
    bubbles: true,
    clientX: x,
    clientY: y,
    pointerId: 1,
    pointerType: 'mouse',
    ...extra,
  }));
}

describe('024/FR-006 stage scene', () => {
  test('024/AC-006.2 draws every published scene kind and answers the pointer', async () => {
    FrontEndCoverage.ensureDom();
    const picks: (number | null)[] = [];
    const opens: number[] = [];
    const lost: string[] = [];
    await specs.reduce(async (previous, spec) => {
      await previous;
      const before = picks.length;
      const host = hostBox();
      const scene = new StageScene(host, spec, 0, {
        onPick: (index) => {
          picks.push(index);
        },
        onOpen: (index) => {
          opens.push(index);
        },
        onHover: () => undefined,
        onLost: () => { lost.push(spec.kind); },
      });
      scene.show(spec);
      scene.select(0);
      scene.turn(0.4);
      scene.zoom(1.2);
      scene.reset();
      const canvas = host.querySelector('canvas');
      if (!canvas) throw new Error(`Missing scene canvas for ${spec.kind}`);
      expect(canvas.getAttribute('aria-hidden')).toBe('true');
      pointer(canvas, 'pointermove', 40, 40);
      pointer(canvas, 'pointerdown', 40, 40);
      pointer(canvas, 'pointermove', 80, 50);
      pointer(canvas, 'pointerup', 80, 50);
      pointer(canvas, 'pointerdown', 50, 50);
      pointer(canvas, 'pointerup', 50, 50);
      pointer(canvas, 'pointerdown', 50, 50, { pointerId: 2 });
      pointer(canvas, 'pointermove', 90, 70, { pointerId: 2 });
      pointer(canvas, 'pointerup', 90, 70, { pointerId: 2 });
      pointer(canvas, 'pointercancel', 50, 50);
      canvas.dispatchEvent(new WheelEvent('wheel', {
        bubbles: true, deltaY: -40, deltaX: 0,
      }));
      canvas.dispatchEvent(new WheelEvent('wheel', {
        bubbles: true, deltaY: 0, deltaX: 40,
      }));
      canvas.dispatchEvent(new MouseEvent('dblclick', {
        bubbles: true, clientX: 40, clientY: 40,
      }));
      canvas.dispatchEvent(new Event('pointerleave'));
      canvas.dispatchEvent(new Event('webglcontextlost'));
      await FrontEndCoverage.pause(40);
      scene.dispose();
      expect(host.querySelector('canvas')).toBeNull();
      // A tap on the effects body chooses an effect only when it hits a mark.
      if (spec.kind !== 'effects') expect(picks.length).toBeGreaterThan(before);
      host.remove();
    }, Promise.resolve());
    expect(lost).toEqual(specs.map((spec) => spec.kind));
    expect(opens).toEqual([]);
  });

  test('the effects stage and the timeline stage mount and accept a choice', async () => {
    FrontEndCoverage.ensureDom();
    const host = hostBox();
    const picks: (number | null)[] = [];
    const effects = new StageScene(host, {
      kind: 'effects',
      color: '#2dd4bf',
      places: [place('rosto'), null],
      labels: ['Pele', 'Sono'],
    }, 0, {
      onPick: (index) => { picks.push(index); },
      onOpen: () => undefined,
      onHover: () => undefined,
      onLost: () => undefined,
    });
    effects.select(1);
    effects.focus(null, false, 'men', ['hair']);
    effects.focus('cardiovascular', true, 'men', []);
    expect(host.querySelector('canvas')).not.toBeNull();
    effects.dispose();
    const line = new StageScene(host, {
      kind: 'timeline',
      color: '#f59e0b',
      stations: [
        { label: 'poucos dias', text: 'O apetite baixa.', span: null },
        {
          label: '2–4 semanas',
          text: 'O peso começa a cair.',
          span: { from: 2, to: 4, unit: 'semana' },
        },
      ],
    }, 0, {
      onPick: (index) => { picks.push(index); },
      onOpen: () => undefined,
      onHover: () => undefined,
      onLost: () => undefined,
    });
    line.select(1);
    expect(host.querySelector('canvas')).not.toBeNull();
    line.dispose();
    host.remove();
  });

  test('005/AC-029.10 keeps untimed marks outside numbered tracks without dropping a station', () => {
    FrontEndCoverage.ensureDom();
    const host = hostBox();
    const added = spyOn(THREE.Object3D.prototype, 'add');
    try {
      const scene = new StageScene(host, {
        kind: 'timeline',
        color: '#f59e0b',
        stations: [
          { label: 'poucos dias', text: 'Sem prazo numérico publicado.' },
          { label: '4 semanas', text: 'Um ponto publicado.', span: { from: 4, to: 4, unit: 'semana' } },
          { label: '4–6 semanas', text: 'Um intervalo publicado.', span: { from: 4, to: 6, unit: 'semana' } },
        ],
      }, null, {
        onPick: () => undefined,
        onOpen: () => undefined,
        onHover: () => undefined,
        onLost: () => undefined,
      });
      try {
        const objects = added.mock.calls.flat();
        const stations = objects.filter((object) => (
          object instanceof THREE.Group && typeof object.userData.index === 'number'
        ));
        expect(stations.map((station) => station.userData.index)).toEqual([0, 1, 2]);
        const untimed = stations.find((station) => station.userData.index === 0)!;
        const firstTime = stations.find((station) => station.userData.index === 1)!;
        expect(untimed.position.x).toBeLessThan(firstTime.position.x);
        const tracks = objects.filter((object) => (
          object instanceof THREE.Mesh && object.geometry instanceof THREE.BoxGeometry
          && object.geometry.parameters.height === 0.016
        ));
        expect(tracks).toHaveLength(2);
        scene.select(0);
        scene.select(2);
        expect(host.querySelector('canvas')).not.toBeNull();
      } finally {
        scene.dispose();
      }
    } finally {
      added.mockRestore();
      host.remove();
    }
  });

  test('the body opens on the side of the chosen place, and turns to the next one (023/AC-022.3)', async () => {
    const host = hostBox();
    Object.defineProperties(host, { clientWidth: { value: 800 }, clientHeight: { value: 600 } });
    const sides: number[] = [];
    const at = (z: number) => ({ men: { x: 0.3, y: 0.8, z }, women: null });
    const beside = { ...place('front'), ...at(0.2) };
    const scene = new StageScene(host, {
      kind: 'signals', color: '#2dd4bf', places: [beside, { ...beside, slug: 'back', ...at(-0.2) }],
    }, 1, {
      onPick: () => undefined,
      onOpen: () => undefined,
      onHover: () => undefined,
      onLost: () => undefined,
      // The two places have the same width, so their sides change together when the body turns.
      onPlaces: ([front]) => { sides.push(Math.sign(front![0] - 400)); },
    });
    scene.mark([0, 1]);
    for (let wait = 0; wait < 100 && !sides.length; wait += 1) {
      // eslint-disable-next-line no-await-in-loop
      await FrontEndCoverage.pause(60);
    }
    const opened = sides.at(-1);
    scene.select(0);
    // A busy machine draws few frames, so the test waits for the turn and not for a time.
    for (let wait = 0; wait < 100 && sides.at(-1) !== 1; wait += 1) {
      // eslint-disable-next-line no-await-in-loop
      await FrontEndCoverage.pause(100);
    }
    expect([opened, sides.at(-1)]).toEqual([-1, 1]);
    scene.dispose();
    host.remove();
  });

  test('the camera frames a system, the marks on the skin, and the whole body (005/AC-036.2, AC-036.5)', () => {
    // The test moves the clock, so the camera reaches its place on any machine.
    let now = performance.now();
    let frame: FrameRequestCallback | null = null;
    const clock = spyOn(performance, 'now').mockImplementation(() => now);
    const frames = spyOn(globalThis, 'requestAnimationFrame').mockImplementation((next) => {
      frame = next;
      return 1;
    });
    const host = hostBox();
    Object.defineProperties(host, { clientWidth: { value: 800 }, clientHeight: { value: 600 } });
    let spots: readonly (readonly [number, number] | null)[] = [];
    const head = { ...place('rosto'), men: { x: 0, y: 1.1, z: 0.2 }, women: { x: 0, y: 1, z: 0.2 } };
    const feet = { ...place('pe'), men: { x: 0, y: -1, z: 0.2 }, women: { x: 0, y: -0.9, z: 0.2 } };
    const scene = new StageScene(host, {
      kind: 'signals', color: '#2dd4bf', places: [head, feet, { ...head, slug: 'so-homem', women: null }],
    }, null, {
      onPick: () => undefined,
      onOpen: () => undefined,
      onHover: () => undefined,
      onLost: () => undefined,
      onPlaces: (places) => { spots = places as typeof spots; },
    });
    const canvas = host.querySelector('canvas')!;
    /** The height between the two points on the picture, after three seconds of frames. */
    const apart = () => {
      for (let count = 0; count < 180; count += 1) {
        now += 1000 / 60;
        frame?.(now);
      }
      return spots[1]![1] - spots[0]![1];
    };
    const whole = apart();
    scene.focus('urinary', true, 'men', []);
    const system = apart();
    expect(system).toBeGreaterThan(whole * 1.2);
    scene.mark([0]);
    scene.focus(null, false, 'men', ['hairline']);
    expect(apart()).toBeGreaterThan(system);
    // Without a mark on the skin the camera keeps the whole body.
    scene.mark([]);
    expect(apart()).toBeCloseTo(whole, 0);
    scene.focus(null, false, 'women', []);
    apart();
    // A place that a body of that sex does not have is nowhere on the picture.
    expect(spots[2]).toBeNull();
    // Two fingers bring the body closer, and a drag turns it.
    const finger = (type: string, pointerId: number, x: number) => pointer(canvas, type, x, 200, { pointerId, pointerType: 'touch' });
    const still = apart();
    finger('pointerdown', 1, 300);
    finger('pointerdown', 2, 340);
    finger('pointermove', 2, 420);
    finger('pointerup', 2, 420);
    finger('pointerup', 1, 300);
    expect(apart()).toBeGreaterThan(still);
    scene.dispose();
    host.remove();
    frames.mockRestore();
    clock.mockRestore();
  });

  test('a slow machine gets a lighter picture, and then fewer of them (005/AC-036.6)', () => {
    let now = performance.now();
    let frame: FrameRequestCallback | null = null;
    const clock = spyOn(performance, 'now').mockImplementation(() => now);
    const frames = spyOn(globalThis, 'requestAnimationFrame').mockImplementation((next) => {
      frame = next;
      return 1;
    });
    // The scene reads a pixel to wait for the graphics card, which answers after `cost`.
    let cost = 0;
    const plain = HTMLCanvasElement.prototype.getContext;
    const answers = spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
      function answer(this: HTMLCanvasElement, type: string) {
        const context = plain.call(this, type) as WebGL2RenderingContext;
        context.readPixels = () => { now += cost; };
        return context;
      } as unknown as typeof plain,
    );
    const host = hostBox();
    Object.defineProperties(host, { clientWidth: { value: 800 }, clientHeight: { value: 600 } });
    let drawn = 0;
    const scene = new StageScene(host, { kind: 'signals', color: '#2dd4bf', places: [place('rosto')] }, null, {
      onPick: () => undefined,
      onOpen: () => undefined,
      onHover: () => undefined,
      onLost: () => undefined,
      onPlaces: () => { drawn += 1; },
    });
    /** How many pictures come out of these frames, each one this long. */
    const pictures = (count: number, long: number) => {
      const before = drawn;
      for (let index = 0; index < count; index += 1) {
        now += long;
        frame?.(now);
      }
      return drawn - before;
    };
    // One long frame, while the files of the body arrive, changes nothing.
    pictures(1, 2000);
    expect(pictures(60, 1000 / 60)).toBe(60);
    // A browser that holds cheap pictures back is no slow machine: every frame has its picture.
    expect(pictures(40, 250)).toBe(40);
    cost = 60;
    // Two runs of very slow frames, and the page gets most of the time.
    pictures(8, 250);
    const slow = pictures(40, 250);
    expect(slow).toBeGreaterThan(8);
    expect(slow).toBeLessThan(21);
    scene.dispose();
    answers.mockRestore();

    // Without a graphics card the scene is light from its first picture.
    const own = HTMLCanvasElement.prototype.getContext;
    const NAME = 0x9246;
    const card = spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
      function answer(this: HTMLCanvasElement, type: string) {
        const context = own.call(this, type) as WebGL2RenderingContext;
        return Object.assign(Object.create(context) as WebGL2RenderingContext, {
          getExtension: () => ({ UNMASKED_RENDERER_WEBGL: NAME, loseContext: () => undefined }),
          getParameter: (asked: number) => (
            asked === NAME ? 'ANGLE (Google, SwiftShader driver)' : context.getParameter(asked)),
        });
      } as unknown as typeof own,
    );
    const light = new StageScene(host, { kind: 'signals', color: '#2dd4bf', places: [place('rosto')] }, null, {
      onPick: () => undefined,
      onOpen: () => undefined,
      onHover: () => undefined,
      onLost: () => undefined,
      onPlaces: () => { drawn += 1; },
    });
    expect(pictures(40, 250)).toBeLessThan(21);
    light.dispose();
    card.mockRestore();
    host.remove();
    frames.mockRestore();
    clock.mockRestore();
  });
});
