import type { Changed } from './topics.ts';

export type Page = { send(text: string): void };
type Follower = { topics: ReadonlySet<string>; sent: Map<string, number> };
export type Read = (
  follow: string[],
  seen: Record<string, number>,
) => Promise<{
  at: number;
  changed: Changed;
}>;

const everyMs = 1000;

/**
 * 040/FR-001: one reading for every open page, and none while no page looks. A page gets a topic
 * only when it follows it, and only when it changed since the last time.
 */
export default class Hub {
  readonly #read: Read;

  readonly #pages = new Map<Page, Follower>();

  readonly #kept = new Map<string, Changed[string]>();

  #timer: ReturnType<typeof setTimeout> | null = null;

  #away = false;

  constructor(read: Read) {
    this.#read = read;
  }

  /** The topics of the screen that a page shows. None while it is hidden. */
  follow(page: Page, topics: readonly string[]): void {
    const sent = this.#pages.get(page)?.sent ?? new Map<string, number>();
    this.#pages.set(page, { topics: new Set(topics), sent });
    // What another page already brought is there at once.
    this.#give(page, Date.now());
    if (this.#timer === null && topics.length > 0) {
      this.#timer = setTimeout(() => {
        this.#tick();
      }, 0);
    }
  }

  leave(page: Page): void {
    this.#pages.delete(page);
  }

  #wanted(): string[] {
    return [...new Set([...this.#pages.values()].flatMap(({ topics }) => [...topics]))];
  }

  // The next reading waits for this one, so a slow server never collects them.
  async #tick(): Promise<void> {
    const wanted = this.#wanted();
    // What nobody follows gets old, so its next follower must not receive it.
    this.#kept.forEach((_, name) => {
      if (!wanted.includes(name)) {
        this.#kept.delete(name);
      }
    });
    try {
      const seen = Object.fromEntries(
        [...this.#kept].map(([name, { version }]) => [name, version]),
      );
      const { at, changed } = await this.#read(wanted, seen);
      Object.entries(changed).forEach(([name, value]) => this.#kept.set(name, value));
      this.#pages.forEach((_, page) => this.#give(page, at, this.#away));
      this.#away = false;
    } catch {
      if (!this.#away) {
        this.#away = true;
        this.#pages.forEach((_, page) => page.send(JSON.stringify({ type: 'unavailable' })));
      }
    }
    this.#timer = this.#wanted().length === 0
      ? null
      : setTimeout(() => {
        this.#tick();
      }, everyMs);
  }

  #give(page: Page, at: number, back = false): void {
    const { topics, sent } = this.#pages.get(page)!;
    const fresh = [...topics].flatMap((name) => {
      const kept = this.#kept.get(name);
      return kept && sent.get(name) !== kept.version ? [[name, kept] as const] : [];
    });
    if (fresh.length === 0 && !back) {
      return;
    }
    fresh.forEach(([name, { version }]) => sent.set(name, version));
    page.send(
      JSON.stringify({
        type: 'state',
        at,
        topics: Object.fromEntries(fresh.map(([name, { value }]) => [name, value])),
      }),
    );
  }
}
