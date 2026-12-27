/** One group of measures, with its own pace: fast while a page follows it, slow while none does. */
export type TopicRule = {
  read: () => Promise<unknown>;
  everyMs: number;
  /** Null for what nobody needs while no page is open. */
  quietMs: number | null;
};
export type Changed = Record<string, { version: number; value: unknown }>;

type Kept = { at: number; version: number; text: string; value: unknown; reading: boolean };

const followedMs = 5000;

/**
 * 040/FR-001: the state of the server in topics. A value that did not change has the same version.
 */
export default class Topics<Name extends string> {
  readonly #rules: Readonly<Record<Name, TopicRule>>;

  readonly #kept = new Map<Name, Kept>();

  readonly #followed = new Map<Name, number>();

  constructor(rules: Readonly<Record<Name, TopicRule>>) {
    this.#rules = rules;
  }

  has = (name: string): name is Name => Object.hasOwn(this.#rules, name);

  value(name: Name): unknown {
    return this.#kept.get(name)?.value;
  }

  /** Reads now, as after an action, so that the page sees its result at once. */
  hurry(...names: Name[]): void {
    names.forEach((name) => {
      const kept = this.#kept.get(name);
      if (kept) {
        kept.at = 0;
      }
    });
  }

  /** Starts what is due. Each topic waits for its own former reading, and for no other topic. */
  tick(now: number): Promise<void>[] {
    return (Object.keys(this.#rules) as Name[]).flatMap((name) => {
      const { everyMs, quietMs } = this.#rules[name];
      const followed = now - (this.#followed.get(name) ?? -Infinity) < followedMs;
      const pace = followed ? everyMs : quietMs;
      const kept = this.#kept.get(name) ?? {
        at: -Infinity,
        version: 0,
        text: '',
        value: undefined,
        reading: false,
      };
      this.#kept.set(name, kept);
      return pace === null || kept.reading || now - kept.at < pace
        ? []
        : [this.#read(name, kept, now)];
    });
  }

  async #read(name: Name, kept: Kept, now: number): Promise<void> {
    Object.assign(kept, { reading: true, at: now });
    try {
      const value = await this.#rules[name].read();
      const text = JSON.stringify(value) ?? 'null';
      if (text !== kept.text) {
        Object.assign(kept, { text, value, version: kept.version + 1 });
      }
    } catch (error) {
      // The former value stays. The journal says why.
      process.stderr.write(`topic ${name}: ${error instanceof Error ? error.message : 'failed'}\n`);
    } finally {
      Object.assign(kept, { reading: false });
    }
  }

  changed(follow: readonly string[], seen: Readonly<Record<string, number>>, now: number): Changed {
    return Object.fromEntries(
      follow.filter(this.has).flatMap((name) => {
        this.#followed.set(name, now);
        const kept = this.#kept.get(name);
        return kept && kept.version > 0 && kept.version !== seen[name]
          ? [[name, { version: kept.version, value: kept.value }]]
          : [];
      }),
    );
  }
}
