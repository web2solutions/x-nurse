import { execFileSync } from 'node:child_process';
import {
  lstatSync, mkdirSync, readFileSync, renameSync, writeFileSync,
} from 'node:fs';
import path from 'node:path';
import cwdGitEnv from './git-env.ts';
import Selection from './selection.ts';

export type Report = { version: 1; files: Record<string, number> };
type History = { report: Report; inventory: ReadonlySet<string> };

/** 024/AC-011.2. Only scheduling data crosses runs, never results or coverage. */
export default class Timings {
  private readonly inventory: Set<string>;

  constructor(files: string[]) {
    this.inventory = new Set(files);
  }

  private static record(value: unknown): value is Record<string, unknown> {
    return !!value && typeof value === 'object' && !Array.isArray(value);
  }

  static measured(input: unknown): input is Report {
    if (!Timings.record(input) || input.version !== 1 || !Timings.record(input.files)) return false;
    const durations = Object.values(input.files);
    return durations.length > 0 && durations.every((ms) => (
      typeof ms === 'number' && Number.isSafeInteger(ms) && ms >= 0 && ms <= 0xffff_ffff
    ));
  }

  private static complete(input: unknown, inventory: ReadonlySet<string>): input is Report {
    if (!Timings.measured(input)) return false;
    const files = Object.keys(input.files);
    return files.length === inventory.size && files.every((file) => inventory.has(file));
  }

  /** Bun 1.4.5 dispatches untimed files first within each timing-balanced chunk. */
  priority(
    input: unknown,
    selected: string[],
    measured: ReadonlySet<string> = this.inventory,
  ): Report | undefined {
    if (!Timings.complete(input, measured) || !selected.length
      || selected.some((file) => !this.inventory.has(file))) {
      return undefined;
    }
    const affected = new Set(selected);
    // Never reintroduce removed cases. New cases have no measurement and start untimed.
    const retained = Object.entries(input.files).filter(([file]) => (
      this.inventory.has(file) && !affected.has(file)
    ));
    if (!retained.length) return undefined;
    return { version: 1, files: Object.fromEntries(retained) };
  }

  private static read(file: string): unknown {
    const stat = lstatSync(file);
    if (!stat.isFile() || stat.size > 1024 * 1024) return undefined;
    return JSON.parse(readFileSync(file, 'utf8'));
  }

  private static lock(root: string): string {
    return Bun.SHA256.hash(readFileSync(path.join(root, 'bun.lock')), 'hex');
  }

  static restore(file: string, root: string): History | undefined {
    try {
      const data = Timings.read(file);
      if (!Timings.record(data) || data.bun !== Bun.revision || data.lock !== Timings.lock(root)
        || typeof data.revision !== 'string' || !/^[0-9a-f]{40}$/u.test(data.revision)) return undefined;
      execFileSync('git', ['merge-base', '--is-ancestor', data.revision, 'origin/dev'], {
        cwd: root, stdio: 'ignore', timeout: 3000, env: cwdGitEnv(),
      });
      // The PR can change the test inventory. Only the measured dev tree proves completeness.
      const inventory = new Set(new Selection(root, 3000).inventory(data.revision));
      if (!Timings.complete(data.report, inventory)) return undefined;
      return { report: data.report, inventory };
    } catch {
      return undefined;
    }
  }

  publish(file: string, root: string, measured: string | Report, revision: string): boolean {
    try {
      const report = typeof measured === 'string' ? Timings.read(measured) : measured;
      if (!Timings.complete(report, this.inventory)
        || execFileSync('git', ['rev-parse', 'HEAD'], {
          cwd: root, encoding: 'utf8', env: cwdGitEnv(),
        }).trim() !== revision) {
        return false;
      }
      const metadata = {
        revision, lock: Timings.lock(root), bun: Bun.revision, report,
      };
      mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
      const next = `${file}.${process.pid}.tmp`;
      writeFileSync(next, JSON.stringify(metadata), { mode: 0o600, flag: 'wx' });
      renameSync(next, file);
      return true;
    } catch {
      return false;
    }
  }
}
