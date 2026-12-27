import type { Snapshot } from './metrics.ts';

export type Page = { send(text: string): void };

const everyMs = 2000;

/** One reading for every open page, and none while no page is open (035/AC-017.5). */
export default class Hub {
  readonly #read: () => Promise<Snapshot>;

  readonly #pages = new Set<Page>();

  #timer: ReturnType<typeof setTimeout> | null = null;

  constructor(read: () => Promise<Snapshot>) {
    this.#read = read;
  }

  join(page: Page): void {
    this.#pages.add(page);
    if (this.#timer === null) {
      this.#timer = setTimeout(() => { this.#tick(); }, 0);
    }
  }

  leave(page: Page): void {
    this.#pages.delete(page);
  }

  // The next reading waits for this one, so a slow server never collects them.
  async #tick(): Promise<void> {
    let message: string;
    try {
      message = JSON.stringify({ type: 'snapshot', snapshot: await this.#read() });
    } catch {
      message = JSON.stringify({ type: 'unavailable' });
    }
    this.#pages.forEach((page) => page.send(message));
    this.#timer = this.#pages.size === 0 ? null : setTimeout(() => { this.#tick(); }, everyMs);
  }
}
