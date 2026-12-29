import { safeText } from './safe-text.ts';

/** One group of measures, with its own pace: fast while a page follows it, slow while none does. */
export type TopicRule = {
  read: () => Promise<unknown>;
  everyMs: number;
  /** Null for what nobody needs while no page is open. */
  quietMs: number | null;
  /** A collector can distinguish an unavailable sentinel from a legitimate empty value. */
  available?: (value: unknown) => boolean;
  dependsOn?: readonly string[];
};
export type Changed = Record<string, { version: number; value: unknown }>;

/** Measurement validity is separate from the transport and from the value's revision. */
export type TopicSource = {
  version: number;
  state: 'current' | 'stale' | 'unavailable';
  lastValidAt: number | null;
  attemptedAt: number;
  everyMs: number;
  error: string | null;
};
export type Sources = Record<string, TopicSource>;

type Kept = {
  at: number; version: number; text: string; value: unknown; reading: boolean;
  startedAt: number; overdue: boolean;
};

const followedMs = 5000;

/**
 * 040/FR-001: the state of the server in topics. A value that did not change has the same version.
 */
export default class Topics<Name extends string> {
  readonly #rules: Readonly<Record<Name, TopicRule>>;

  readonly #kept = new Map<Name, Kept>();

  readonly #followed = new Map<Name, number>();

  readonly #sources = new Map<Name, TopicSource>();

  constructor(rules: Readonly<Record<Name, TopicRule>>) {
    this.#rules = rules;
  }

  has = (name: string): name is Name => Object.hasOwn(this.#rules, name);

  static sourceKey = (name: string): string => `source:${name}`;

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
    // Expire every pending source before any dependent can start, regardless of rule order.
    this.#kept.forEach((kept, name) => {
      const { everyMs, quietMs } = this.#rules[name];
      if (kept.reading && !kept.overdue
        && now - kept.startedAt > Math.max(everyMs, quietMs ?? 0)) {
        Object.assign(kept, { overdue: true });
        this.#source(name, kept.startedAt, false, [], 'A coleta não foi concluída no intervalo esperado.');
      }
    });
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
        startedAt: -Infinity,
        overdue: false,
      };
      this.#kept.set(name, kept);
      return pace === null || kept.reading || now - kept.at < pace
        ? []
        : [this.#read(name, kept, now)];
    });
  }

  async #read(name: Name, kept: Kept, now: number): Promise<void> {
    // hurry() may change the scheduler's at while this read is pending.
    Object.assign(kept, {
      reading: true, at: now, startedAt: now, overdue: false,
    });
    try {
      const rule = this.#rules[name];
      const dependencies = (rule.dependsOn ?? []).map((dependency) => (
        this.has(dependency) ? this.#sources.get(dependency) : undefined));
      if (dependencies.some((source) => !source || source.state !== 'current')) {
        throw new Error('A required measurement source is unavailable.');
      }
      const value = await rule.read();
      const currentDependencies = (rule.dependsOn ?? []).map((dependency) => (
        this.has(dependency) ? this.#sources.get(dependency) : undefined));
      if (currentDependencies.some((source) => !source || source.state !== 'current')) {
        throw new Error('A required measurement source is unavailable.');
      }
      if (rule.available && !rule.available(value)) {
        throw new Error('The collector could not provide a valid measurement.');
      }
      const text = JSON.stringify(value) ?? 'null';
      if (text !== kept.text) {
        Object.assign(kept, { text, value, version: kept.version + 1 });
      }
      this.#source(name, now, true, dependencies);
    } catch (error) {
      this.#source(name, now, false);
      // The former value stays, but its validity changes and the journal is redacted.
      process.stderr.write(`topic ${name}: ${safeText(error instanceof Error ? error.message : 'failed')}\n`);
    } finally {
      Object.assign(kept, { reading: false });
    }
  }

  #source(
    name: Name,
    now: number,
    valid: boolean,
    dependencies: (TopicSource | undefined)[] = [],
    error = 'Não foi possível atualizar esta fonte.',
  ): void {
    const former = this.#sources.get(name);
    const measuredAt = Math.min(now, ...dependencies.map((source) => source?.lastValidAt ?? now));
    const lastValidAt = valid ? measuredAt : former?.lastValidAt ?? null;
    const failedState = lastValidAt === null ? 'unavailable' : 'stale';
    const intervals = dependencies.map((source) => source?.everyMs ?? 0);
    this.#sources.set(name, {
      version: (former?.version ?? 0) + 1,
      state: valid ? 'current' : failedState,
      lastValidAt,
      attemptedAt: now,
      everyMs: Math.max(this.#rules[name].everyMs, ...intervals),
      error: valid ? null : error,
    });
  }

  /** 040/FR-017: unchanged values keep their revision; measurement validity has its own. */
  sources(follow: readonly string[], seen: Readonly<Record<string, number>>): Sources {
    return Object.fromEntries(follow.filter(this.has).flatMap((name) => {
      const source = this.#sources.get(name);
      return source && source.version !== seen[Topics.sourceKey(name)] ? [[name, source]] : [];
    }));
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
