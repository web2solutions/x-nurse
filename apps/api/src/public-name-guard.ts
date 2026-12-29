import { existsSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BackendError } from '@x-nurse/application';

export type PublicGuardEnv = Record<string, string | undefined>;

export default class PublicNameGuard {
  readonly #patterns: readonly string[];

  constructor(patterns: readonly string[]) {
    this.#patterns = patterns.map((pattern) => pattern.trim().toLowerCase()).filter(Boolean);
    if (this.#patterns.length === 0) throw new BackendError('internal', 'config.names_empty', 'The blocked-name list is empty.');
  }

  matches(text: string): boolean {
    const lower = text.toLowerCase();
    return this.#patterns.some((pattern) => lower.includes(pattern));
  }

  /** Removes only denied identity tokens; surrounding facts and units remain. */
  redact(text: string): string {
    const stripped = this.#patterns.reduce((current, pattern) => (
      current.replace(
        new RegExp(`\\s*(?:\\b(?:da|do|de|by|from)\\s+)?${PublicNameGuard.escape(pattern)}\\s*`, 'giu'),
        ' ',
      )
    ), text);
    return stripped
      .replace(/\(\s*\)/gu, '')
      .replace(/[^\S\n]{2,}/gu, ' ')
      .replace(/[^\S\n]+([,.;:!?])/gu, '$1')
      .trim();
  }

  static load(env: PublicGuardEnv, home = os.homedir()): PublicNameGuard | null {
    const dedicatedInline = env.PUBLIC_NAME_GUARD_PATTERNS;
    const dedicatedFile = env.PUBLIC_NAME_GUARD_FILE;
    const defaultDedicatedFile = path.join(home, '.config/x-nurse/public-name-guard');
    const dedicatedExists = existsSync(defaultDedicatedFile);
    let inline: string | undefined;
    let file: string;
    if (dedicatedInline !== undefined) {
      inline = dedicatedInline;
      file = dedicatedFile ?? defaultDedicatedFile;
    } else if (dedicatedFile !== undefined) {
      file = dedicatedFile ?? defaultDedicatedFile;
    } else if (env.NAME_GUARD_PATTERNS !== undefined) {
      inline = env.NAME_GUARD_PATTERNS;
      file = env.NAME_GUARD_FILE ?? path.join(home, '.config/x-nurse/name-guard');
    } else if (env.NAME_GUARD_FILE !== undefined) {
      file = env.NAME_GUARD_FILE;
    } else if (dedicatedExists) {
      file = defaultDedicatedFile;
    } else {
      file = env.NAME_GUARD_FILE ?? path.join(home, '.config/x-nurse/name-guard');
    }
    let raw: string[] | null = null;
    if (inline !== undefined) {
      raw = inline.trim() ? inline.split(/[\n,]/u) : [];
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
