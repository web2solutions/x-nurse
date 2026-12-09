import { existsSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export type PublicGuardEnv = Record<string, string | undefined>;

export default class PublicNameGuard {
  readonly #patterns: readonly string[];

  constructor(patterns: readonly string[]) {
    this.#patterns = patterns.map((pattern) => pattern.trim().toLowerCase()).filter(Boolean);
    if (this.#patterns.length === 0) throw new Error('The blocked-name list is empty.');
  }

  matches(text: string): boolean {
    const lower = text.toLowerCase();
    return this.#patterns.some((pattern) => lower.includes(pattern));
  }

  /** Removes only denied identity tokens; surrounding facts and units remain. */
  redact(text: string): string {
    return this.#patterns.reduce((current, pattern) => (
      current.replace(new RegExp(PublicNameGuard.escape(pattern), 'giu'), '')
    ), text);
  }

  static load(env: PublicGuardEnv, home = os.homedir()): PublicNameGuard | null {
    const inline = env.NAME_GUARD_PATTERNS;
    const file = env.NAME_GUARD_FILE ?? path.join(home, '.config/x-nurse/name-guard');
    let raw: string[] | null = null;
    if (inline && inline.trim()) {
      raw = inline.split(/[\n,]/u);
    } else if (existsSync(file)) {
      raw = readFileSync(file, 'utf8').split('\n');
    }
    const patterns = raw?.map((pattern) => pattern.trim()).filter(Boolean) ?? [];
    return patterns.length > 0 ? new PublicNameGuard(patterns) : null;
  }

  private static escape(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
  }
}
