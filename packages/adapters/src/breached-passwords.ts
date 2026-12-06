import { readFileSync } from 'node:fs';
import type { BreachedPasswords } from '@x-nurse/application';

export default class BreachedPasswordFile implements BreachedPasswords {
  private readonly passwords: Set<string>;

  constructor(file: string) {
    const text = readFileSync(file, 'utf8');
    this.passwords = new Set(
      text.split('\n').map((line) => line.trim()).filter((line) => (
        line.length > 0 && !line.startsWith('#')
      )),
    );
  }

  contains(password: string): boolean {
    return this.passwords.has(password);
  }

  count(): number {
    return this.passwords.size;
  }
}
