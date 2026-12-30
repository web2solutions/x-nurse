export type ToastTone = 'info' | 'success' | 'failure';

/** One thing the person can still do about the toast, such as undoing (014/FR-014). */
export type ToastAction = { label: string; run: () => void };

export type Toast = {
  id: number;
  tone: ToastTone;
  title: string;
  description: string;
  /** Clock reading when the toast leaves on its own; 0 keeps it until dismissed. */
  expiresAt: number;
  action: ToastAction | null;
};

export type ToastInput = {
  tone?: ToastTone;
  title: string;
  description?: string;
  /** Milliseconds until the toast leaves on its own; 0 keeps it until dismissed. */
  ttlMs?: number;
  action?: ToastAction;
};

/** The default time a toast stays before leaving on its own. */
export const TOAST_TTL_MS = 6_000;

/**
 * Transient one-way feedback of 009/FR-008 (XNU-45): a toast confirms an action that has no
 * visible result of its own, and a failure toast names what went wrong. The store is framework
 * free — the React viewport subscribes to `snapshot()` and owns the dismissal timers, so the
 * class stays testable without a DOM. A toast never carries a person's data: the title says
 * what happened, the description says why.
 */
export default class Toasts {
  readonly #now: () => number;

  #toasts: Toast[] = [];

  #snapshot: Toast[] = [];

  #nextId = 1;

  readonly #listeners = new Set<() => void>();

  constructor(now: () => number = Date.now) {
    this.#now = now;
  }

  /** The visible toasts; the same array until a change, safe for useSyncExternalStore. */
  snapshot(): Toast[] {
    return this.#snapshot;
  }

  /** Adds a toast and returns its id. An empty title adds nothing and returns 0. */
  push(input: ToastInput): number {
    const title = input.title.trim();
    if (title === '') {
      return 0;
    }
    const ttl = input.ttlMs ?? TOAST_TTL_MS;
    const toast: Toast = {
      id: this.#nextId,
      tone: input.tone ?? 'info',
      title,
      description: input.description?.trim() ?? '',
      expiresAt: ttl > 0 ? this.#now() + ttl : 0,
      action: input.action ?? null,
    };
    this.#nextId += 1;
    this.#toasts = [...this.#toasts, toast];
    this.#emit();
    return toast.id;
  }

  dismiss(id: number): void {
    const rest = this.#toasts.filter((toast) => toast.id !== id);
    if (rest.length === this.#toasts.length) {
      return;
    }
    this.#toasts = rest;
    this.#emit();
  }

  /** Drops the toasts whose time has passed; returns whether any left. */
  prune(): boolean {
    const now = this.#now();
    const kept = this.#toasts.filter((toast) => toast.expiresAt === 0 || toast.expiresAt > now);
    if (kept.length === this.#toasts.length) {
      return false;
    }
    this.#toasts = kept;
    this.#emit();
    return true;
  }

  /** Clock reading of the next self-dismissal, or null when nothing leaves on its own. */
  nextExpiry(): number | null {
    const times = this.#toasts.map((toast) => toast.expiresAt).filter((time) => time > 0);
    return times.length === 0 ? null : Math.min(...times);
  }

  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  #emit(): void {
    this.#snapshot = [...this.#toasts];
    this.#listeners.forEach((listener) => listener());
  }
}
