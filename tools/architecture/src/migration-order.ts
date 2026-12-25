import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import path from 'node:path';

const directory = 'packages/adapters/migrations';

/** A new migration sorts after every one already on origin/dev (019/FR-010, decision 0041). */
export default class MigrationOrder {
  static misplaced(landed: readonly string[], present: readonly string[]): string[] {
    const last = [...landed].sort().at(-1) ?? '';
    return present.filter((name) => !landed.includes(name) && name <= last).sort();
  }

  /** Throws when origin/dev is missing, so that the check never passes unread. */
  static check(root: string, base = 'refs/remotes/origin/dev'): string[] {
    const landed = execFileSync('git', ['ls-tree', '--name-only', `${base}:${directory}`], {
      cwd: root, encoding: 'utf8',
    }).split('\n').filter((name) => name.endsWith('.cjs'));
    const present = readdirSync(path.join(root, directory)).filter((name) => name.endsWith('.cjs'));
    return MigrationOrder.misplaced(landed, present);
  }
}
