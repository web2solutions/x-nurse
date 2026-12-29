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

  readonly #storm = new Map<string, { minute: number; count: number }>();

  constructor(options: RequestTraceOptions) {
    this.#options = options;
  }

  /** The code of the request that goes on, or null outside one. */
  get code(): string | null {
    return this.#storage.getStore()?.request ?? null;
  }

  /** Follows one request. `route` is its pattern, never its address. */
  async run(
    asked: { method: string; route: string; correlation: string },
    work: () => Promise<Response>,
  ): Promise<Response> {
    const open: Open = {
      ...asked, request: randomUUID().replaceAll('-', ''), started: performance.now(), steps: [], more: 0,
    };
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
    const cause = BackendError.describe(error);
    const key = `${cause.name}|${cause.code}|${cause.place}`;
    const minute = Math.floor(performance.now() / 60_000);
    const former = this.#storm.get(key);
    const count = former?.minute === minute ? former.count + 1 : 1;
    const hidden = former && former.minute !== minute
      ? Math.max(0, former.count - mostEachMinute) : 0;
    this.#storm.set(key, { minute, count });
    if (count > mostEachMinute) {
      return;
    }
    this.#write({
      ...this.#base(this.#storage.getStore()),
      kind: 'error',
      ...cause,
      status: BackendError.statusOf(error),
      causes: BackendError.causesOf(error),
      meta: { ...BackendError.metaOf(error), ...(hidden > 0 ? { hidden } : {}) },
      origin,
    });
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

  /** Every call to another service becomes a step, by its host only: a path can carry a value. */
  fetch<Call extends (url: string, init: RequestInit) => Promise<Response>>(call: Call): Call {
    return ((url: string, init: RequestInit) => this.step(
      'call',
      `${init?.method ?? 'GET'} ${URL.canParse(url) ? new URL(url).host : 'unknown'}`,
      () => call(url, init),
    )) as Call;
  }

  /** Every message that this service sends becomes a step, by the name of the message. */
  mailer<Mailer extends object>(mailer: Mailer): Mailer {
    return new Proxy(mailer, {
      get: (target, name) => {
        const value: unknown = Reflect.get(target, name, target);
        return typeof value === 'function' ? (...args: unknown[]) => (
          this.step('mail', String(name), async () => (
            Reflect.apply(value, target, args) as unknown))) : value;
      },
    });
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
      // The log itself failed. Saying so would fail again, and the answer matters more.
    }
  }
}
