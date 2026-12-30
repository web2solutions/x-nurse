/**
 * Interactive time for transient notices (029/FR-005, XNU-439). A notice lives six seconds
 * of answered page time. The main thread can be held that long by the first software-rendered
 * 3D drawing; a wall clock would let the Desfazer notice leave before the person could touch
 * it. A frame advances the clock by at most MAX_FRAME_ADVANCE_MS, so a blocked stretch counts
 * almost nothing. Timers scheduled here fire only once the same interactive time has passed,
 * so a deferred write never lands before its notice leaves.
 */
export const MAX_FRAME_ADVANCE_MS = 50;

/** Drives the clock with frame timestamps; returns a stop function. */
export type FramePump = (emit: (frameNow: number) => void) => () => void;

type Due = { at: number; run: () => void };

type FrameApi = {
  requestAnimationFrame?: (frame: (frameNow: number) => void) => number;
  cancelAnimationFrame?: (id: number) => void;
};

const frameApi = globalThis as unknown as FrameApi;

const intervalPump: FramePump = (emit) => {
  const id = setInterval(() => emit(Date.now()), 16);
  return () => clearInterval(id);
};

const framePump: FramePump = (emit) => {
  const request = frameApi.requestAnimationFrame;
  const cancel = frameApi.cancelAnimationFrame;
  if (request === undefined || cancel === undefined) {
    return intervalPump(emit);
  }
  let id = request.call(globalThis, function frame(frameNow: number) {
    emit(frameNow);
    id = request.call(globalThis, frame);
  });
  return () => cancel.call(globalThis, id);
};

export class ActiveTime {
  readonly #pump: FramePump;

  #total = 0;

  #last: number | null = null;

  #stop: (() => void) | null = null;

  readonly #due = new Map<number, Due>();

  #nextId = 1;

  constructor(pump: FramePump = framePump) {
    this.#pump = pump;
  }

  /** Interactive milliseconds since the first frame. Starts the pump on first use. */
  now(): number {
    this.#ensureStarted();
    return this.#total;
  }

  /** Runs `run` after `ms` of interactive time; returns a cancel function. */
  after(ms: number, run: () => void): () => void {
    this.#ensureStarted();
    const id = this.#nextId;
    this.#nextId += 1;
    this.#due.set(id, { at: this.#total + ms, run });
    return () => this.#due.delete(id);
  }

  #ensureStarted(): void {
    if (this.#stop !== null) {
      return;
    }
    this.#stop = this.#pump((frameNow: number) => {
      // The first frame only sets the baseline: time before it is not answered page time.
      if (this.#last !== null) {
        this.#total += Math.min(Math.max(0, frameNow - this.#last), MAX_FRAME_ADVANCE_MS);
      }
      this.#last = frameNow;
      [...this.#due].forEach(([id, due]) => {
        if (due.at <= this.#total) {
          this.#due.delete(id);
          due.run();
        }
      });
    });
  }
}

/**
 * The app-wide interactive clock. One pump serves every notice; a store constructed with
 * `activeNow` expires by answered page time (toast-store), and `afterActive` defers the
 * matching write by the same clock (useDelay), so the notice and its action never drift
 * apart under a blocked main thread.
 */
export const activeTime = new ActiveTime();

/** Interactive milliseconds; pass as the Toasts clock so a notice lives answered page time. */
export const activeNow = (): number => activeTime.now();

/** Runs `run` after `ms` of interactive time; returns a cancel function. */
export const afterActive = (ms: number, run: () => void): (() => void) => activeTime.after(ms, run);
