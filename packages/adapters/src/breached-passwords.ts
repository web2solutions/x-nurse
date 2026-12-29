import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { BackendError, BreachedPasswords } from '@x-nurse/domain';

/** SHA-1 as lowercase hexadecimal, as stored in the breached-password list. */
export function sha1Hex(text: string): string {
  return createHash('sha1').update(text, 'utf8').digest('hex');
}

/**
 * Loads the offline breached-password list shipped with the API (002/FR-027). Only
 * well-formed SHA-1 lines are kept, then deduplicated and sorted, so the domain
 * checker holds its binary-search invariant no matter how the file was produced.
 * An absent or empty list fails start-up rather than silently accepting everything.
 */
export function loadBreachedPasswords(path: string): BreachedPasswords {
  const hashes = readFileSync(path, 'utf8')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => /^[0-9a-f]{40}$/u.test(line));
  if (hashes.length === 0) {
    throw new BackendError('internal', 'passwords.list_empty', `Breached-password list at ${path} has no usable entries.`);
  }
  return new BreachedPasswords([...new Set(hashes)].sort(), sha1Hex);
}

/** The list bundled with the adapters package: <adapters>/data/breached-passwords.sha1.txt. */
export function bundledBreachedPasswords(): BreachedPasswords {
  return loadBreachedPasswords(new URL('../data/breached-passwords.sha1.txt', import.meta.url).pathname);
}
