import type { LogSource } from './log-sources.ts';

type Resume = { ok: true; after: string | null } | { ok: false };

/** A cursor cannot silently move a subscription to another source. */
export default class LogCursor {
  static valid = (value: unknown): value is string => (
    typeof value === 'string' && /^[\w=;-]{1,300}$/u.test(value));

  static read(source: LogSource, value: unknown): Resume {
    if (value === null || value === undefined) return { ok: true, after: null };
    if (typeof value !== 'object') return { ok: false };
    const candidate = value as Record<string, unknown>;
    return candidate.source === source && LogCursor.valid(candidate.id)
      ? { ok: true, after: candidate.id } : { ok: false };
  }
}
