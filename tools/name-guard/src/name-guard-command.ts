import { readFileSync } from 'node:fs';
import type NameGuard from './name-guard.ts';

export default class NameGuardCommand {
  /** Git writes `%x00` as a NUL byte, so commit headers cannot collide with file text. */
  static readonly format = '--format=%x00commit:%H%n%B';

  private static readonly marker = '\u0000commit:';

  private readonly guard: NameGuard;

  private readonly git: (args: string[]) => string;

  private readonly write: (text: string) => void;

  constructor(guard: NameGuard, git: (args: string[]) => string, write: (text: string) => void) {
    this.guard = guard;
    this.git = git;
    this.write = write;
  }

  run(mode: string, argument?: string): number {
    if (mode === 'staged') {
      return this.staged();
    }
    if (mode === 'message' && argument) {
      return this.message(readFileSync(argument, 'utf8'));
    }
    if (mode === 'history') {
      return this.history();
    }
    this.write('usage: name-guard staged | message <file> | history\n');
    return 2;
  }

  private staged(): number {
    if (this.guard.addedLinesMatch(this.git(['diff', '--cached', '-U0', '--no-color']))) {
      this.write('name-guard: blocked, staged changes contain a confidential name.\n');
      return 1;
    }
    if (this.guard.matches(this.git(['diff', '--cached', '--name-only']))) {
      this.write('name-guard: blocked, a staged file name contains a confidential name.\n');
      return 1;
    }
    return 0;
  }

  private message(text: string): number {
    const body = text.split('\n').filter((line) => !line.startsWith('#')).join('\n');
    if (this.guard.matches(body)) {
      this.write('name-guard: blocked, the commit message contains a confidential name.\n');
      return 1;
    }
    return 0;
  }

  /**
   * Commits HEAD adds after origin/dev. A name already on origin/dev does not block a later push.
   * A commit this push would newly introduce still fails.
   */
  private history(): number {
    const log = this.git(['log', 'origin/dev..HEAD', '-p', '--no-color', NameGuardCommand.format]);
    const commits = this.guard.commitsWithHits(log, NameGuardCommand.marker);
    if (commits.length > 0) {
      this.write(`name-guard: confidential name found in commits:\n${commits.join('\n')}\n`);
      return 1;
    }
    return 0;
  }
}
