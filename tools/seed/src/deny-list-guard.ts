import { readFile } from 'node:fs/promises';

/*
 * Rejects catalog records whose stored text contains a confidential deny-listed
 * term (spec 006, FR-009, AC-009.1). The list lives outside the repository
 * (plan 006: one UTF-8 entry per line, path in SEED_DENY_LIST_PATH); the guard
 * names the matched field and never the term — not in results, not in errors.
 *
 * Matching is a case-insensitive substring scan: the fail-closed default for
 * "contains a term" (plan 006). An absent, unreadable, or empty list stops the
 * run instead of weakening the guard (plan 006 §6, fail-closed).
 */
export interface DenyListField {
  readonly name: string;
  readonly text: string;
}

export interface DenyListHit {
  /* The field name only; the matched term is never carried out of the guard. */
  readonly field: string;
}

export type DenyListEnv = Record<string, string | undefined>;

export default class DenyListGuard {
  readonly #terms: readonly string[];

  constructor(terms: readonly string[]) {
    if (terms.length === 0) {
      throw new Error('deny list is empty; the seed must not run without it');
    }
    this.#terms = terms;
  }

  static async fromFile(path: string): Promise<DenyListGuard> {
    let text: string;
    try {
      text = await readFile(path, 'utf8');
    } catch {
      throw new Error(`deny list at ${path} is unreadable; nothing imported`);
    }
    const terms = text
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    if (terms.length === 0) {
      throw new Error('deny list is empty; the seed must not run without it');
    }
    return new DenyListGuard(terms);
  }

  static async fromEnv(env: DenyListEnv): Promise<DenyListGuard> {
    const path = env.SEED_DENY_LIST_PATH;
    if (!path) {
      throw new Error('SEED_DENY_LIST_PATH is required; nothing imported');
    }
    return DenyListGuard.fromFile(path);
  }

  fields(fields: readonly DenyListField[]): DenyListHit[] {
    return fields.flatMap((field) => {
      const text = field.text.toLowerCase();
      return this.#terms.some((term) => text.includes(term.toLowerCase()))
        ? [{ field: field.name }]
        : [];
    });
  }
}
