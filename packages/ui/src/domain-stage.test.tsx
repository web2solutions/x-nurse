import {
  beforeAll, describe, expect, spyOn, test,
} from 'bun:test';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import FrontEndCoverage from '../../../tools/test-coverage/front-end-coverage';
import { DomainStage } from './components/UI/scenes/domain-stage';
import type { SceneSpec } from './scene-layout';

const spec: SceneSpec = { kind: 'chain', colors: ['#22d3ee', '#f59e0b'] };

// The first load of the 3D program takes longer than any wait below on a slow machine.
beforeAll(async () => {
  FrontEndCoverage.ensureDom();
  await import('./components/UI/scenes/stage-scene');
});

/** A stage whose place on the screen and whose reduced motion the test decides. */
async function stage(releases: boolean) {
  FrontEndCoverage.ensureDom();
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  let see: ((here: boolean) => void) | undefined;
  const own = globalThis.IntersectionObserver;
  globalThis.IntersectionObserver = function Observer(answer: IntersectionObserverCallback) {
    // The first observer belongs to the stage; the scene has one of its own.
    see ??= (here) => answer([{ isIntersecting: here } as IntersectionObserverEntry], {} as never);
    return { observe: () => {}, disconnect: () => {} };
  } as unknown as typeof IntersectionObserver;
  let reduced = false;
  let changed = () => {};
  const media = spyOn(window, 'matchMedia').mockImplementation(() => ({
    get matches() { return reduced; },
    addEventListener: (_type: string, listener: () => void) => { changed = listener; },
    removeEventListener: () => {},
  }) as unknown as MediaQueryList);
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(<DomainStage spec={spec} label="Cena" selected={null} releases={releases} poster={null} />);
  });
  const settle = () => act(async () => { await FrontEndCoverage.pause(80); });
  return {
    scenes: () => host.querySelectorAll('canvas').length,
    settle,
    scroll: async (...steps: boolean[]) => {
      await act(async () => { steps.forEach((here) => see?.(here)); });
      await settle();
    },
    reduce: async (on: boolean) => {
      reduced = on;
      await act(async () => { changed(); });
      await settle();
    },
    close: async () => {
      await act(async () => { root.unmount(); });
      media.mockRestore();
      globalThis.IntersectionObserver = own;
      host.remove();
    },
  };
}

describe('005/NFR-016 a stage that releases its scene', () => {
  test('has a scene only while the visitor is near', async () => {
    const view = await stage(true);
    try {
      // Away again before the program of the scene arrives.
      await view.scroll(true, false);
      expect(view.scenes()).toBe(0);
      await view.scroll(true);
      expect(view.scenes()).toBe(1);
      await view.scroll(false);
      expect(view.scenes()).toBe(0);
      // Motion comes back while the stage is far.
      await view.reduce(true);
      await view.reduce(false);
      expect(view.scenes()).toBe(0);
      await view.scroll(true);
      expect(view.scenes()).toBe(1);
      await view.scroll(false, true);
      expect(view.scenes()).toBe(1);
    } finally {
      await view.close();
    }
  });

  test('any other stage keeps its scene, and waits for the first visit', async () => {
    const view = await stage(false);
    try {
      await view.reduce(false);
      expect(view.scenes()).toBe(0);
      await view.scroll(true);
      await view.reduce(true);
      expect(view.scenes()).toBe(0);
      await view.reduce(false);
      expect(view.scenes()).toBe(1);
    } finally {
      await view.close();
    }
  });
});
