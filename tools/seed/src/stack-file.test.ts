import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'bun:test';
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
    expect(extras.ready.filter((item) => item.type === 'supply')).toHaveLength(32);
    // The items another catalog owns keep its type, and harm control links to them (023/FR-007).
    expect(extras.ready.filter((item) => item.type === 'peptide').map(({ slug }) => slug)).toContain('hcg');
    expect(extras.ready.filter((item) => item.type === 'supplement').map(({ slug }) => slug)).toContain('dim');
    const ostarine = extras.ready.find((item) => item.slug === 'ostarine');
    expect(ostarine?.texts.summary?.pt).not.toContain('Não é prescrição');
    expect(ostarine?.texts.summary?.pt?.length).toBeGreaterThan(0);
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

  it('names every reason a stack record can be refused', () => {
    const member = {
      slug: 'ostarine', name: 'Ostarine', span: 'week', doseMin: 20, doseMax: 25, unit: 'mg',
    };
    const phase = {
      label: 'Semanas 1–8', weekFrom: 1, weekTo: 8, span: 'week',
    };
    const stack = {
      slug: 'recomp',
      name: 'Recomp',
      categories: ['muscle-gain'],
      summary: 'A short summary.',
      phases: [phase],
      members: [member],
    };
    const refused = (item: unknown, reason: string, name = 'Recomp') => {
      const loaded = StackFile.load([item]);
      expect(loaded.ready).toEqual([]);
      expect(loaded.rejected[0]).toEqual({ name, reason });
    };

    expect(StackFile.load({}).rejected).toEqual([
      { name: '', reason: 'the stack seed is not a list' },
    ]);
    refused(null, 'the record is not an object', '');
    refused({ ...stack, slug: 'Bad' }, 'the slug is not usable');
    refused({ ...stack, name: '' }, 'the name is missing', '');
    refused({ ...stack, summary: '' }, 'the summary is missing');
    refused({ ...stack, categories: 'muscle-gain' }, 'the categories are not a list');
    refused({ ...stack, categories: ['Muscle'] }, 'a category slug is not usable');
    refused({ ...stack, phases: 'later' }, 'the phases are not a list');
    refused({ ...stack, phases: [null, phase] }, 'a phase is not an object');
    refused({ ...stack, phases: [{ ...phase, span: 'year' }] }, 'a phase span is not usable');
    refused({ ...stack, members: 'later' }, 'the members are not a list');
    refused({ ...stack, members: [null, member] }, 'a member is not an object');
    refused(
      { ...stack, members: [{ ...member, weekFrom: 2, weekTo: 1 }] },
      'a member span is not usable',
    );
    refused(
      { ...stack, members: [{ ...member, frequency: '' }] },
      'a member note is not usable',
    );
    refused({ ...stack, risk: 1 }, 'the risk is not usable');

    const kept = StackFile.load([{
      ...stack,
      risk: null,
      members: [{ ...member, frequency: 'Once daily', note: 'With water' }],
    }]);
    expect(kept.rejected).toEqual([]);
    expect(kept.ready[0]?.members[0]).toMatchObject({
      weekFrom: null, weekTo: null, frequency: 'Once daily', note: 'With water',
    });
    expect(kept.ready[0]?.risk).toBeNull();
  });
});
