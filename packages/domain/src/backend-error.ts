import type { LogCause } from './log-line';

/** 038/FR-001: the closed set of kinds, each with the status of its answer. */
export const errorKinds = {
  validation: 400,
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  locked: 423,
  internal: 500,
  not_implemented: 501,
  dependency: 503,
} as const;
export type ErrorKind = keyof typeof errorKinds;
export type ErrorMeta = Readonly<Record<string, string | number | boolean>>;

const word = /^[\w.-]{1,60}$/u;
const mostCauses = 5;

type Foreign = {
  name?: unknown; code?: unknown; original?: unknown; parent?: unknown; cause?: unknown;
  table?: unknown; constraint?: unknown; stack?: unknown;
};

const known = (value: unknown): string | null => (
  typeof value === 'string' && word.test(value) ? value : null);

/** The first place of our own code, or the first place. */
function placeOf(stack: unknown): string {
  const frames = (typeof stack === 'string' ? stack : '').split('\n').map((line) => line.trim())
    .filter((line) => /^at .+:\d+:\d+\)?$/u.test(line));
  const own = frames.find((line) => !line.includes('node_modules') && !line.includes('node:'));
  return (own ?? frames[0] ?? '').replace(/^at /u, '').replace(/(?:file:\/\/)?\/[^\s()]*?\/(?=(?:apps|packages)\/)/u, '');
}

/**
 * 038/FR-001, FR-014: one error of the backend, with all the data of its diagnosis. The words of
 * an error that another library made stay out, because it can quote the value that it refused, and
 * that value can be health data (002/NFR-006).
 */
export default class BackendError extends Error {
  override readonly name: string = 'BackendError';

  readonly kind: ErrorKind;

  readonly code: string;

  readonly meta: ErrorMeta;

  constructor(kind: ErrorKind, code: string, message: string, options: {
    cause?: unknown; meta?: ErrorMeta;
  } = {}) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.kind = kind;
    this.code = code;
    this.meta = options.meta ?? {};
  }

  get status(): number {
    return errorKinds[this.kind];
  }

  /** What any value that was thrown says of itself. */
  static describe(error: unknown): LogCause {
    if (!(error instanceof Error)) {
      return {
        name: 'UnknownError', code: 'none', place: '', message: '[hidden]',
      };
    }
    const { name, code, original } = error as Foreign;
    const inner = Object(original) as Foreign;
    return {
      name: known(name) ?? 'Error',
      code: known(inner.code) ?? known(code) ?? 'none',
      place: placeOf(error.stack),
      message: error instanceof BackendError ? error.message.slice(0, 300) : '[hidden]',
    };
  }

  /** The names that help to repair, from the listed fields only. */
  static metaOf(error: unknown): Record<string, string | number | boolean> {
    if (error instanceof BackendError) {
      return { ...error.meta };
    }
    const outer = Object(error) as Foreign;
    const inner = Object(outer.original ?? outer) as Foreign;
    return Object.fromEntries((['table', 'constraint'] as const)
      .flatMap((name) => (known(inner[name]) ? [[name, known(inner[name])!]] : [])));
  }

  static statusOf(error: unknown): number {
    return error instanceof BackendError ? error.status : errorKinds.internal;
  }

  /** The chain of the causes. One that points to itself ends it. */
  static causesOf(error: unknown): LogCause[] {
    const found: LogCause[] = [];
    const seen = new Set<unknown>([error]);
    let next = (Object(error) as Foreign).cause ?? (Object(error) as Foreign).original;
    while (next !== undefined && next !== null && !seen.has(next) && found.length < mostCauses) {
      seen.add(next);
      found.push(BackendError.describe(next));
      next = (Object(next) as Foreign).cause ?? (Object(next) as Foreign).original;
    }
    return found;
  }

  toJSON(): LogCause & { kind: ErrorKind; status: number; meta: ErrorMeta; causes: LogCause[] } {
    return {
      ...BackendError.describe(this),
      kind: this.kind,
      status: this.status,
      meta: this.meta,
      causes: BackendError.causesOf(this),
    };
  }
}
