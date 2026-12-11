import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import CompoundSnapshot from './compound-snapshot.ts';
import StackFile from './stack-file.ts';

describe('committed SARM, supply, and stack seeds (006/FR-024)', () => {
  it('keeps the recomp dose as a range and publishes both new product types', () => {
    const products = JSON.parse(readFileSync(new URL('../../../seed/sarms-supplies.json', import.meta.url), 'utf8')) as unknown;
    const stacks = JSON.parse(readFileSync(new URL('../../../seed/stacks.json', import.meta.url), 'utf8')) as unknown;
    const extras = CompoundSnapshot.loadExtras(products);
    const loaded = StackFile.load(stacks);
    expect(extras.rejected).toEqual([]);
    expect(extras.ready.filter((item) => item.type === 'SARM')).toHaveLength(13);
    expect(extras.ready.filter((item) => item.type === 'supply')).toHaveLength(24);
    const ostarine = extras.ready.find((item) => item.slug === 'ostarine');
    expect(ostarine?.texts.summary?.pt?.startsWith('Não é prescrição')).toBe(true);
    expect(loaded.rejected).toEqual([]);
    expect(loaded.ready).toHaveLength(32);
    const recomp = loaded.ready.find((item) => item.slug === 'first-sarm-cycle-recomp');
    expect(recomp?.members.find((member) => member.slug === 'ostarine')).toMatchObject({
      doseMin: 20, doseMax: 25, unit: 'mg', weekFrom: 1, weekTo: 8,
    });
    expect(JSON.stringify(products)).not.toContain('null');
    expect(JSON.stringify(stacks)).not.toContain('null');
  });

  it('rejects a stack whose dose range was collapsed into one unusable value', () => {
    const loaded = StackFile.load([{
      slug: 'bad',
      name: 'Bad',
      categories: [],
      summary: 'A short summary.',
      phases: [],
      members: [{
        slug: 'ostarine', name: 'Ostarine', span: 'week', doseMin: 25, doseMax: 20, unit: 'mg',
      }],
    }]);
    expect(loaded.ready).toEqual([]);
    expect(loaded.rejected[0]?.reason).toBe('a member dose is not usable');
  });
});
