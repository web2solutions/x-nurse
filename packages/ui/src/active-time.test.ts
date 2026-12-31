import { describe, expect, test } from 'bun:test';
import { ActiveTime, MAX_FRAME_ADVANCE_MS } from './active-time';
import Toasts from './toast-store';

// 029/FR-005 (XNU-439): a notice lives six seconds of answered page time. A frame advances
// the interactive clock by at most MAX_FRAME_ADVANCE_MS, so a stretch in which the main
// thread is held — the first software-rendered 3D drawing — does not eat the Desfazer
// notice, and a timer scheduled on this clock fires only after the same interactive time.

/** A hand pump the test drives frame by frame. */
function pumped() {
  const emitters: ((frameNow: number) => void)[] = [];
  const clock = new ActiveTime((emit) => {
    emitters.push(emit);
    return () => {
      emitters.length = 0;
    };
  });
  let frameNow = 0;
  const frame = (advanceMs: number) => {
    frameNow += advanceMs;
    [...emitters].forEach((emit) => emit(frameNow));
  };
  clock.now(); // start the pump, as a store constructed with activeNow does on the page
  return { clock, frame, now: () => frameNow };
}

describe('ActiveTime', () => {
  test('the first frame sets the baseline and adds no time', () => {
    const { clock, frame } = pumped();
    frame(1_000);
    expect(clock.now()).toBe(0);
  });

  test('frames advance interactive time by their delta', () => {
    const { clock, frame } = pumped();
    frame(1_000);
    frame(16);
    frame(17);
    expect(clock.now()).toBe(33);
  });

  test('a blocked stretch counts at most one frame advance', () => {
    const { clock, frame } = pumped();
    frame(1_000);
    // The main thread is held for six seconds: the next frame arrives all at once.
    frame(7_000);
    expect(clock.now()).toBe(MAX_FRAME_ADVANCE_MS);
    // Six seconds of wall time did not pass in interactive time: the notice is still up.
    expect(clock.now()).toBeLessThan(6_000);
  });

  test('after fires only once the interactive budget has passed', () => {
    const { clock, frame } = pumped();
    frame(1_000);
    let fired = 0;
    clock.after(100, () => { fired += 1; });
    frame(50);
    expect(fired).toBe(0);
    frame(70);
    expect(fired).toBe(1);
    // A due timer fires exactly once.
    frame(80);
    expect(fired).toBe(1);
  });

  test('a blocked stretch does not fire an interactive timer early', () => {
    const { clock, frame } = pumped();
    frame(1_000);
    let fired = 0;
    clock.after(6_200, () => { fired += 1; });
    // 6.2s held in one step: still not enough interactive time (only one frame advance).
    frame(7_200);
    expect(fired).toBe(0);
    frame(7_240);
    frame(7_260);
    frame(7_300);
    // 50 + 40 + 20 + 40 = 150 interactive ms, still far from the 6.2s budget.
    expect(fired).toBe(0);
  });

  test('cancel keeps an interactive timer from firing without cancelling another', () => {
    const { clock, frame } = pumped();
    frame(1_000);
    const fired: string[] = [];
    const cancel = clock.after(100, () => { fired.push('cancelled'); });
    clock.after(100, () => { fired.push('kept'); });
    cancel();
    frame(50);
    frame(50);
    expect(fired).toEqual(['kept']);
  });

  test('a notice expires before its deferred write on the same clock', () => {
    const { clock, frame } = pumped();
    frame(1_000);
    const events: string[] = [];
    const toasts = new Toasts(() => clock.now());
    toasts.push({ title: 'Excluído', ttlMs: 6_000 });
    clock.after(6_200, () => { events.push('write'); });
    while (clock.now() < 6_000) {
      frame(100);
      if (toasts.prune()) events.push('expired');
    }
    expect(events).toEqual(['expired']);
    while (clock.now() < 6_200) {
      frame(100);
    }
    expect(events).toEqual(['expired', 'write']);
  });

  test('a toast store on this clock keeps its notice through a block', () => {
    const { clock, frame } = pumped();
    frame(1_000);
    const toasts = new Toasts(() => clock.now());
    toasts.push({ title: 'Excluído', ttlMs: 6_000 });
    // Held for six seconds: the wall clock would already have expired the notice.
    frame(7_000);
    expect(toasts.prune()).toBe(false);
    // Interactive time passes and the notice leaves on its own.
    while (clock.now() < 6_000) {
      frame(100);
    }
    expect(toasts.prune()).toBe(true);
    expect(toasts.snapshot()).toHaveLength(0);
  });
});
