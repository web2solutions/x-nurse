import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

export type GuardEnv = Record<string, string | undefined>;

export interface NameGuard {
  denied: (text: string) => boolean;
}

/**
 * Reads the blocked names the same way the import CLI does (NAME_GUARD_PATTERNS inline,
 * then NAME_GUARD_FILE, then ~/.config/x-nurse/name-guard). Returns undefined when no list
 * is configured: the import itself stays fail-closed, so generation only adds an early
 * warning path for the curated content (constitution IX).
 */
export function loadNameGuard(env: GuardEnv, home: string): NameGuard | undefined {
  const inline = env.NAME_GUARD_PATTERNS;
  const file = env.NAME_GUARD_FILE ?? path.join(home, '.config/x-nurse/name-guard');
  let raw: string[] | undefined;
  if (inline && inline.trim()) {
    raw = inline.split(/[\n,]/u);
  } else if (existsSync(file)) {
    raw = readFileSync(file, 'utf8').split('\n');
  }
  const patterns = raw?.map((pattern) => pattern.trim().toLowerCase()).filter(Boolean) ?? [];
  if (patterns.length === 0) {
    return undefined;
  }
  return { denied: (text) => patterns.some((pattern) => text.toLowerCase().includes(pattern)) };
}

/** Walks every string of a block with its dotted path (arrays carry their index). */
export function blockStrings(value: unknown, base = ''): [string, string][] {
  if (typeof value === 'string') {
    return [[base, value]];
  }
  if (Array.isArray(value)) {
    return value.flatMap((item, index) => blockStrings(item, `${base}[${index}]`));
  }
  if (value !== null && typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>).flatMap(([key, item]) => (
      blockStrings(item, base === '' ? key : `${base}.${key}`)
    ));
  }
  return [];
}
