/**
 * One hash of everything that can change a public page of a release (spec 039, T-015). The release
 * command keeps the pages of the version in use when the new package has the same one.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

/** What no public page shows. Everything else counts, so that a new directory is never missed. */
const left = new Set(['apps/web', 'apps/backoffice-web', 'infra', 'RELEASE', 'PAGES_FINGERPRINT']);
const made = new Set(['node_modules', '.next', 'dist', '.git']);

export default class PagesFingerprint {
  /** `settings` are what a build takes from outside: only the public values of the site count. */
  static of(source: string, settings: Record<string, string | undefined> = {}): string {
    const hash = createHash('sha256');
    PagesFingerprint.#files(source, '').sort().forEach((name) => {
      const content = createHash('sha256').update(readFileSync(path.join(source, name))).digest('hex');
      hash.update(`${name}\0${content}\n`);
    });
    Object.keys(settings).filter((name) => name.startsWith('NEXT_PUBLIC_')).sort()
      .forEach((name) => hash.update(`${name}=${settings[name]}\n`));
    return hash.digest('hex');
  }

  static #files(source: string, folder: string): string[] {
    return readdirSync(path.join(source, folder), { withFileTypes: true }).flatMap((entry) => {
      const name = folder ? `${folder}/${entry.name}` : entry.name;
      if (left.has(name) || made.has(entry.name)) return [];
      if (entry.isDirectory()) return PagesFingerprint.#files(source, name);
      return entry.isFile() ? [name] : [];
    });
  }
}

if (import.meta.main) {
  const [source] = process.argv.slice(2);
  if (!source) throw new Error('usage: pages-fingerprint.ts SOURCE');
  process.stdout.write(`${PagesFingerprint.of(source, process.env)}\n`);
}
