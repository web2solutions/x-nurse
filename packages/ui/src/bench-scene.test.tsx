import {
  describe, expect, spyOn, test,
} from 'bun:test';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import BenchScene from './components/UI/scenes/bench-scene';
import {
  arrival, benchActs, benchAnchors, benchSample, BENCH_FRAME, frameDistance, frameSpot,
  type BenchAnchor, type Spot,
} from './bench-layout';

type Clock = {
  run: (count: number, each?: number) => void; pass: (time: number) => void; restore: () => void;
};

/** The test moves the clock, so the scene takes the same steps on any machine. */
function clockwork(): Clock {
  FrontEndCoverage.ensureDom();
  let now = performance.now();
  let frame: FrameRequestCallback | null = null;
  const clock = spyOn(performance, 'now').mockImplementation(() => now);
  const frames = spyOn(globalThis, 'requestAnimationFrame').mockImplementation((next) => {
    frame = next;
    return 1;
  });
  return {
    run: (count, each = 1000 / 60) => {
      for (let step = 0; step < count && frame; step += 1) {
        const next = frame;
        frame = null;
        now += each;
        next(now);
      }
    },
    pass: (time) => { now += time; },
    restore: () => {
      clock.mockRestore();
      frames.mockRestore();
    },
  };
}

function open(onLost = () => {}) {
  FrontEndCoverage.ensureDom();
  const host = document.createElement('div');
  Object.defineProperties(host, { clientWidth: { value: 800 }, clientHeight: { value: 640 } });
  document.body.append(host);
  let spots: ReadonlyMap<BenchAnchor, Spot> = new Map();
  let drawn = 0;
  const scene = new BenchScene(host, benchSample, 'eat', {
    // The scene says where its objects are on every picture.
    onSpots: (next) => {
      spots = next;
      drawn += 1;
    },
    onLost,
  });
  return {
    host, scene, spots: () => spots, drawn: () => drawn,
  };
}

const pointer = (target: EventTarget, type: string, x: number, pointerType = 'mouse') => {
  target.dispatchEvent(new PointerEvent(type, {
    bubbles: true, clientX: x, clientY: 200, pointerId: 1, pointerType,
  }));
};

describe('005/FR-050 FR-051 the opening of the home page in 3D', () => {
  test('keeps the whole frame in any box, and an object lands on its place', () => {
    expect(frameSpot(0, 0, 2)).toEqual([0.5, 0.5]);
    expect(frameSpot(1, 0, BENCH_FRAME * 2)[0]).toBe(1.5);
    expect(frameSpot(0, 1, BENCH_FRAME / 2)[1]).toBe(-0.5);
    expect(frameDistance(10, BENCH_FRAME * 3)).toBe(10);
    expect(frameDistance(10, BENCH_FRAME / 2)).toBe(20);
    expect([arrival(-1), arrival(0), arrival(1), arrival(4)]).toEqual([0, 0, 1, 1]);
    expect(arrival(0.5)).toBeGreaterThan(0.5);
  });

  test('005/AC-051.3 each choice brings its own labeled objects inside the frame', () => {
    const clock = clockwork();
    const { host, scene, spots } = open();
    try {
      expect(host.querySelector('canvas')?.getAttribute('aria-hidden')).toBe('true');
      benchActs.forEach((act) => {
        scene.choose(act);
        clock.run(240);
        expect([...spots().keys()].sort()).toEqual([...benchAnchors[act]].sort());
        [...spots().values()].flat().forEach((share) => {
          expect(share).toBeGreaterThan(0);
          expect(share).toBeLessThan(1);
        });
      });
    } finally {
      scene.dispose();
      clock.restore();
      host.remove();
    }
  });

  test('005/FR-055 draws only while something moves, and leaves no canvas behind', () => {
    const clock = clockwork();
    const { host, scene, drawn } = open();
    const pictures = (count: number) => {
      const before = drawn();
      clock.run(count);
      return drawn() - before;
    };
    try {
      clock.run(10);
      expect(pictures(60)).toBe(0);
      scene.idle(true);
      expect(pictures(60)).toBe(60);
      scene.idle(false);
      clock.run(5);
      expect(pictures(60)).toBe(0);
      const canvas = host.querySelector('canvas')!;
      pointer(canvas, 'pointerdown', 100);
      pointer(window, 'pointermove', 180);
      pointer(window, 'pointerup', 180);
      pointer(window, 'pointermove', 240, 'touch');
      expect(pictures(200)).toBeGreaterThan(20);
      scene.choose('eat');
      expect(pictures(60)).toBe(0);
    } finally {
      scene.dispose();
      clock.restore();
    }
    expect(host.querySelector('canvas')).toBeNull();
    host.remove();
  });

  test('a paced browser keeps the scene; a slow machine gets a lighter one and then the still', () => {
    const clock = clockwork();
    let lost = 0;
    let reads = 0;
    let cost = 0;
    // The scene reads a pixel to wait for the graphics card, which answers after `cost`.
    const own = HTMLCanvasElement.prototype.getContext;
    const card = spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
      function answer(this: HTMLCanvasElement, type: string) {
        const context = own.call(this, type) as WebGL2RenderingContext;
        context.readPixels = () => {
          reads += 1;
          clock.pass(cost);
        };
        return context;
      } as unknown as typeof own,
    );
    const { host, scene } = open(() => { lost += 1; });
    try {
      scene.idle(true);
      // Every picture is late, and costs nothing: the browser holds them back.
      clock.run(120, 80);
      expect(reads).toBeGreaterThan(0);
      expect(lost).toBe(0);
      // Now the graphics card takes long for each picture.
      cost = 60;
      clock.run(60, 80);
      expect(lost).toBe(0);
      clock.run(120, 80);
      expect(lost).toBeGreaterThan(0);
    } finally {
      scene.dispose();
      card.mockRestore();
      clock.restore();
      host.remove();
    }
  });

  test('a lost context gives the place to the still', () => {
    let lost = 0;
    const { host, scene } = open(() => { lost += 1; });
    const canvas = host.querySelector('canvas')!;
    canvas.dispatchEvent(new Event('webglcontextlost'));
    expect(lost).toBe(1);
    scene.paint();
    scene.dispose();
    // The browser reports the context that the scene gave back; the next visit still gets a scene.
    canvas.dispatchEvent(new Event('webglcontextlost'));
    expect(lost).toBe(1);
    host.remove();
  });
});
