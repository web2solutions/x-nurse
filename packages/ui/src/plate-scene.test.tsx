import {
  describe, expect, spyOn, test,
} from 'bun:test';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import PlateScene from './components/UI/scenes/plate-scene';
import { plateShapes, spots, type PlateItem } from './plate-layout';

const item = (shape: PlateItem['shape'], x = 0, y = 0, size = 1): PlateItem => ({
  key: shape, name: shape, shape, x, y, size,
});

const pointer = (canvas: Element, type: string, x: number, y: number) => {
  canvas.dispatchEvent(new PointerEvent(type, {
    bubbles: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse',
  }));
};

describe('029/T-029 the plate in 3D', () => {
  test('spreads the pieces inside the food, always the same way', () => {
    expect(spots(0, 1)).toHaveLength(1);
    expect(spots(1, 1)[0]).toMatchObject({ x: 0, z: 0 });
    const many = spots(60, 0.5);
    expect(many.every(({ x, z }) => Math.hypot(x, z) <= 0.5)).toBe(true);
    expect(spots(60, 0.5)).toEqual(many);
  });

  test('draws every food, changes the dish, answers the pointer, and leaves nothing behind', async () => {
    FrontEndCoverage.ensureDom();
    const host = document.createElement('div');
    document.body.append(host);
    const picks: (number | null)[] = [];
    let lost = 0;
    const scene = new PlateScene(host, plateShapes.map((shape) => item(shape)), {
      onPick: (index) => picks.push(index),
      onHover: () => undefined,
      onLost: () => { lost += 1; },
    });
    const canvas = host.querySelector('canvas')!;
    expect(canvas.getAttribute('aria-hidden')).toBe('true');
    scene.select(0);
    scene.turn(0.4);
    await FrontEndCoverage.pause(60);
    scene.show([item('rice', 10, 0), item('egg', -20, 0, 1.3)]);
    scene.show([item('rice', 20, 5), item('egg', -20, 0, 0.8), item('rice', 0, 0)]);
    pointer(canvas, 'pointermove', 40, 40);
    pointer(canvas, 'pointerdown', 40, 40);
    pointer(canvas, 'pointermove', 90, 60);
    pointer(canvas, 'pointerup', 90, 60);
    expect(picks).toHaveLength(0);
    pointer(canvas, 'pointerdown', 40, 40);
    pointer(canvas, 'pointerup', 40, 40);
    expect(picks).toHaveLength(1);
    canvas.dispatchEvent(new Event('pointerleave'));
    canvas.dispatchEvent(new Event('webglcontextlost'));
    expect(lost).toBe(1);
    await FrontEndCoverage.pause(60);
    scene.dispose();
    expect(host.querySelector('canvas')).toBeNull();
    host.remove();
  });

  test('without a graphics card every food is in place at once and nothing moves alone', async () => {
    FrontEndCoverage.ensureDom();
    const host = document.createElement('div');
    document.body.append(host);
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
    const frames = spyOn(globalThis, 'requestAnimationFrame');
    try {
      const scene = new PlateScene(host, [item('rice'), item('egg', 20, 0)], {
        onPick: () => undefined, onHover: () => undefined, onLost: () => undefined,
      });
      await FrontEndCoverage.pause(120);
      const still = frames.mock.calls.length;
      await FrontEndCoverage.pause(120);
      expect(frames.mock.calls.length).toBe(still);
      scene.show([item('rice', 0, 0, 1.4)]);
      await FrontEndCoverage.pause(60);
      expect(frames.mock.calls.length).toBeLessThanOrEqual(still + 2);
      expect(frames.mock.calls.length).toBeGreaterThan(still);
      scene.dispose();
    } finally {
      frames.mockRestore();
      card.mockRestore();
      host.remove();
    }
  });

  test('late pictures make it lighter only when the graphics card is slow', () => {
    FrontEndCoverage.ensureDom();
    let now = performance.now();
    let frame: FrameRequestCallback | null = null;
    let cost = 0;
    const clock = spyOn(performance, 'now').mockImplementation(() => now);
    const frames = spyOn(globalThis, 'requestAnimationFrame').mockImplementation((next) => {
      frame = next;
      return 1;
    });
    /** The width of the drawing after each run. */
    const widths: number[] = [];
    const own = HTMLCanvasElement.prototype.getContext;
    const card = spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
      function answer(this: HTMLCanvasElement, type: string) {
        const context = own.call(this, type) as WebGL2RenderingContext;
        context.readPixels = () => { now += cost; };
        return context;
      } as unknown as typeof own,
    );
    const host = document.createElement('div');
    Object.defineProperties(host, { clientWidth: { value: 400 }, clientHeight: { value: 400 } });
    document.body.append(host);
    const scene = new PlateScene(host, [item('rice')], {
      onPick: () => undefined, onHover: () => undefined, onLost: () => undefined,
    });
    const late = () => {
      for (let index = 0; index < 20 && frame; index += 1) {
        const next = frame;
        frame = null;
        now += 100;
        next(now);
      }
      widths.push(host.querySelector('canvas')!.width);
    };
    try {
      late();
      cost = 60;
      scene.turn(0.4);
      scene.show([item('rice', 20, 0), item('egg', -20, 0)]);
      late();
      expect(widths[1]).toBeLessThan(widths[0]!);
    } finally {
      scene.dispose();
      card.mockRestore();
      frames.mockRestore();
      clock.mockRestore();
      host.remove();
    }
  });
});
