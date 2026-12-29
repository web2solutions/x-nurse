import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import {
  BackendError, logVersion, type LogBase, type LogError, type LogLine, type LogStep,
} from '@x-nurse/domain';
import type { Sequelize } from 'sequelize';

type Open = {
  request: string; correlation: string | null; route: string | null; method: string;
  started: number; steps: LogStep[]; more: number;
};
export type RequestTraceOptions = {
  readonly write: (line: string) => void;
  readonly version: string;
  readonly now?: () => Date;
};

const mostSteps = 200;
const mostEachMinute = 50;
const longestShape = 300;
const slowMs = 1000;
const inside = /^(?:localhost|127\.0\.0\.1|\[::1\])$/u;
/** The server asks these by itself, again and again: its checks of health, and its jobs. */
const routine = /^(?:GET \/v1\/health|POST \/v1\/jobs\/[\w-]+)$/u;
const round = (ms: number) => Math.round(ms * 10) / 10;

/**
 * 038/FR-010 to FR-013: follows each request through every wait, and writes one line for its
 * trace and one for each unexpected error. A failure of its own never reaches the answer.
 */
export default class RequestTrace {
  static readonly header = 'x-request-code';

  /** A statement without any of its values (038, section 9). */
  static shapeOf(sql: string): string {
    return sql.slice(0, 4000).replace(/\s+/gu, ' ')
      .replace(/\$(\w*)\$[\s\S]*?(?:\$\1\$|$)/gu, '$1')
      .replace(/'(?:[^']|'')*(?:'|$)/gu, '$')
      .replace(/(?<![\w$"])-?\d[\w.-]*/gu, '$')
      .replace(/\((?:\$(?:::\w+)?(?:, ?)?){2,}\)/gu, '($)')
      .trim()
      .slice(0, longestShape);
  }

  readonly #storage = new AsyncLocalStorage<Open>();

  readonly #options: RequestTraceOptions;

  /** The errors of this minute. The lines of a storm that were not written are counted. */
  readonly #storm = new Map<string, { count: number; hidden: number; last: LogError | null }>();

  /** The end of this minute, while it has an error. */
  #minute: ReturnType<typeof setTimeout> | null = null;

  /** The errors that their step already kept. The same one goes on to who asked. */
  readonly #kept = new WeakSet<object>();

  constructor(options: RequestTraceOptions) {
    this.#options = options;
  }

  /** The code of the request that goes on, or null outside one. */
  get code(): string | null {
    return this.#storage.getStore()?.request ?? null;
  }

  /** Follows the start of the process, so that its lines have a code of their own (FR-010). */
  start<Result>(work: () => Promise<Result>): Promise<Result> {
    return this.#storage.run(RequestTrace.#open({ method: 'START', route: 'start', correlation: null }), work);
  }

  /** Follows one request. `route` is its pattern, never its address. */
  async run(
    asked: { method: string; route: string; correlation: string },
    work: () => Promise<Response>,
  ): Promise<Response> {
    const open = RequestTrace.#open(asked);
    let status = 0;
    try {
      const answer = await this.#storage.run(open, work);
      status = answer.status;
      answer.headers.set(RequestTrace.header, open.request);
      return answer;
    } finally {
      const ms = round(performance.now() - open.started);
      if (!RequestTrace.#isQuiet(open, status, ms)) {
        this.#write({
          ...this.#base(open), kind: 'trace', method: open.method, status, ms, steps: open.steps, more: open.more,
        });
      }
    }
  }

  /** One step of the request that goes on. Outside a request it only does the work. */
  async step<Result>(what: LogStep['what'], name: string, work: () => Promise<Result>): Promise<Result> {
    const open = this.#storage.getStore();
    if (!open) {
      return work();
    }
    const step: LogStep = {
      what, name, startMs: round(performance.now() - open.started), ms: 0, code: null,
    };
    if (open.steps.length < mostSteps) {
      open.steps.push(step);
    } else {
      open.more += 1;
    }
    const began = performance.now();
    try {
      return await work();
    } catch (error) {
      step.code = BackendError.describe(error).code;
      throw error;
    } finally {
      step.ms = round(performance.now() - began);
    }
  }

  /** Keeps an unexpected error. A storm of one error is not written whole (038, section 10). */
  fail(error: unknown, origin: LogError['origin'] = 'request'): void {
    if (this.#kept.has(Object(error) as object)) {
      return;
    }
    const cause = BackendError.describe(error);
    const line: LogError = {
      ...this.#base(this.#storage.getStore()),
      kind: 'error',
      ...cause,
      status: BackendError.statusOf(error),
      causes: BackendError.causesOf(error),
      meta: BackendError.metaOf(error),
      origin,
    };
    const key = `${cause.name}|${cause.code}|${cause.place}`;
    const storm = this.#storm.get(key) ?? { count: 0, hidden: 0, last: null };
    this.#storm.set(key, storm);
    this.#minute ??= RequestTrace.#later(() => this.flush());
    storm.count += 1;
    if (storm.count > mostEachMinute) {
      storm.hidden += 1;
      storm.last = line;
    } else {
      this.#write(line);
    }
  }

  /**
   * Ends the minute: one line stands for the others of each storm. `hidden` is how many it stands
   * for beside itself, so the count of the panel is exact (AC-004.1).
   */
  flush(): void {
    clearTimeout(this.#minute ?? undefined);
    this.#minute = null;
    this.#storm.forEach(({ hidden, last }) => {
      if (last) {
        this.#write({ ...last, meta: { ...last.meta, hidden: hidden - 1 } });
      }
    });
    this.#storm.clear();
  }

  log(text: string): void {
    this.#write({ ...this.#base(this.#storage.getStore()), kind: 'log', text: text.slice(0, 2000) });
  }

  /** Every query of this database becomes a step, by its shape. */
  database(database: Sequelize): Sequelize {
    const query = database.query.bind(database) as (...args: unknown[]) => Promise<unknown>;
    Object.assign(database, {
      query: (sql: string | { query: string }, ...more: unknown[]) => (
        this.#storage.getStore() === undefined ? query(sql, ...more)
          : this.step('query', RequestTrace.shapeOf(typeof sql === 'string' ? sql : sql.query), () => query(sql, ...more))),
    });
    return database;
  }

  /**
   * Every call to another service becomes a step, by its host only: a path can carry a value. One
   * that does not answer is also kept as an error, because who asked often goes on without it. A
   * call inside this server is not: the site has its own watch and its own queue (002/FR-024).
   */
  fetch<Call extends (url: string, init: RequestInit) => Promise<Response>>(call: Call): Call {
    return ((url: string, init: RequestInit) => {
      const { host, hostname } = URL.canParse(url) ? new URL(url) : { host: 'unknown', hostname: 'unknown' };
      const name = `${init?.method ?? 'GET'} ${host}`;
      const work = () => call(url, init);
      return inside.test(hostname) ? this.step('call', name, work) : this.#watched('call', name, work);
    }) as Call;
  }

  /**
   * Every use of this service becomes a step, by the name of its method. A failure is also kept as
   * an error, because who uses it often goes on without it (FR-009).
   */
  service<Service extends object>(what: 'call' | 'mail', service: Service): Service {
    return new Proxy(service, {
      get: (target, name) => {
        const value: unknown = Reflect.get(target, name, target);
        return typeof value === 'function' ? (...args: unknown[]) => (
          this.#watched(what, String(name), async () => (
            Reflect.apply(value, target, args) as unknown))) : value;
      },
    });
  }

  async #watched<Result>(what: 'call' | 'mail', name: string, work: () => Promise<Result>): Promise<Result> {
    try {
      return await this.step(what, name, work);
    } catch (error) {
      this.fail(error, this.code === null ? 'work' : 'request');
      if (error instanceof Error) {
        this.#kept.add(error);
      }
      throw error;
    }
  }

  static #open(asked: { method: string; route: string; correlation: string | null }): Open {
    return {
      ...asked, request: randomUUID().replaceAll('-', ''), started: performance.now(), steps: [], more: 0,
    };
  }

  /** The timer never keeps a process alive. */
  static #later(work: () => void): ReturnType<typeof setTimeout> {
    const timer = setTimeout(work, 60_000);
    timer.unref();
    return timer;
  }

  /** 038/AC-012.3: a routine request that went well says nothing new, and would hide the others. */
  static #isQuiet({ route, steps }: Open, status: number, ms: number): boolean {
    return routine.test(route ?? '') && status >= 200 && status < 300 && ms < slowMs
      && steps.every(({ code }) => code === null);
  }

  #base(open: Open | undefined): LogBase {
    return {
      v: logVersion,
      at: (this.#options.now?.() ?? new Date()).toISOString(),
      request: open?.request ?? null,
      correlation: open?.correlation ?? null,
      route: open?.route ?? null,
      version: this.#options.version,
      process: `${process.pid}`,
    };
  }

  #write(line: LogLine): void {
    try {
      this.#options.write(JSON.stringify(line));
    } catch {
      // Expected: the log itself failed. Saying so would fail again, and the answer matters more.
    }
  }
}
