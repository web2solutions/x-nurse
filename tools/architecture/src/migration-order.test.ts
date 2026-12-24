import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'bun:test';
import MigrationOrder from './migration-order.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

describe('migration order (019/FR-010, AC-010.1)', () => {
  it('names a new migration that sorts before the newest landed one', () => {
    const landed = ['20270101-a.cjs', '20270102-b.cjs'];
    expect(MigrationOrder.misplaced(landed, [...landed, '20261224-late.cjs', '20270103-c.cjs']))
      .toEqual(['20261224-late.cjs']);
    // A branch behind dev lacks the newest file and still has to sort after it.
    expect(MigrationOrder.misplaced(landed, ['20270101-a.cjs', '20270101-z.cjs']))
      .toEqual(['20270101-z.cjs']);
    expect(MigrationOrder.misplaced([], ['20270101-a.cjs'])).toEqual([]);
  });

  it('accepts the migrations of this checkout', () => {
    expect(MigrationOrder.check(root)).toEqual([]);
  });

  it('fails when the base cannot be read', () => {
    expect(() => MigrationOrder.check(root, 'refs/remotes/origin/absent')).toThrow();
  });
});
