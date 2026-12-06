import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

/** Reads the blocked names from the CI secret or from a file outside the repository (XNU-1). */
export default class PatternSource {
  private readonly env: Record<string, string | undefined>;

  private readonly home: string;

  constructor(env: Record<string, string | undefined>, home: string) {
    this.env = env;
    this.home = home;
  }

  load(): string[] | undefined {
    const inline = this.env.NAME_GUARD_PATTERNS;
    if (inline && inline.trim()) {
      return inline.split(/[\n,]/);
    }
    const file = this.env.NAME_GUARD_FILE ?? path.join(this.home, '.config/x-nurse/name-guard');
    if (existsSync(file)) {
      return readFileSync(file, 'utf8').split('\n');
    }
    return undefined;
  }
}
