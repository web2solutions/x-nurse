import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'bun:test';
import CriterionCoverage from './criterion-coverage.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const spec = '- **AC-001.1** — Given one.\n- **AC-001.2** — Given two.';
const table = (first: string, second: string) => [
  '| T-001 | One | FR-001 / AC-001.1, AC-001.2 | - | e2e |',
  '| T-002 | Two | FR-001 / AC-001.2 | T-001 | e2e |',
  `- [${first}] T-001`, `- [${second}] T-002`,
].join('\n');

describe('CriterionCoverage (029/NFR-003)', () => {
  it('asks nothing of a task that is not done', () => {
    expect(new CriterionCoverage('029', spec, table(' ', ' ')).problems([])).toEqual([]);
  });

  it('fails for each criterion whose tasks are all done and that no test names', () => {
    expect(new CriterionCoverage('029', spec, table('x', ' ')).problems([]))
      .toEqual(['029/AC-001.1 has no end-to-end test']);
    expect(new CriterionCoverage('029', spec, table('x', 'x')).problems([]))
      .toEqual(['029/AC-001.1 has no end-to-end test', '029/AC-001.2 has no end-to-end test']);
  });

  it('accepts only the title of a running test that names this spec', () => {
    const coverage = new CriterionCoverage('029', spec, table('x', ' '));
    expect(coverage.problems(["test('029/AC-001.1 opens', async () => {});"])).toEqual([]);
    [
      "test('AC-001.1 of another spec', async () => {});",
      "test('014/AC-001.1 of another spec', async () => {});",
      "test('029/AC-001.10 is another one', async () => {});",
      "test.skip('029/AC-001.1 does not run', async () => {});",
      '// 029/AC-001.1 in a comment',
    ].forEach((source) => expect(coverage.problems([source])).toHaveLength(1));
  });

  it('fails for a criterion without a task', () => {
    expect(new CriterionCoverage('029', `${spec}\n- **AC-009.1** — Given.`, table(' ', ' ')).problems([]))
      .toEqual(['029/AC-009.1 has no task']);
  });

  it('finds no problem in spec 029 as committed', () => {
    const feature = path.join(root, 'specs/features/029-nutrition-experience');
    const e2e = path.join(root, 'e2e');
    const tests = readdirSync(e2e, { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.spec.ts'))
      .map((file) => readFileSync(path.join(e2e, file), 'utf8'));
    const coverage = new CriterionCoverage(
      '029',
      readFileSync(path.join(feature, 'spec.md'), 'utf8'),
      readFileSync(path.join(feature, 'tasks.md'), 'utf8'),
    );
    expect(coverage.criteria()).toHaveLength(45);
    expect(coverage.problems(tests)).toEqual([]);
  });
});
