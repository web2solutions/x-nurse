import { describe, expect, it } from 'bun:test';
import type { StackSummary } from '@x-nurse/contracts';
import {
  narrowStacks, readStackQuery, riskRank, stackHref, stackSpanLabel, uncategorized, unrated,
} from './stack-list';

const stack = (over: Partial<StackSummary>): StackSummary => ({
  slug: 'recomp',
  name: 'Recomp',
  categories: ['muscle-gain'],
  risk: 'Moderate',
  summary: 'Entry.',
  weekFrom: 1,
  weekTo: 8,
  span: 'week',
  compounds: 2,
  memberSlugs: [],
  controlStack: false,
  ...over,
});

describe('stack list', () => {
  it('names a single unit and leaves a mixed span as numbers', () => {
    expect(stackSpanLabel(stack({}))).toBe('Semanas 1–8');
    expect(stackSpanLabel(stack({ span: 'day', weekFrom: 1, weekTo: 3 }))).toBe('Dias 1–3');
    expect(stackSpanLabel(stack({ span: null, weekFrom: 1, weekTo: 12 }))).toBe('1–12');
    expect(stackSpanLabel(stack({ weekFrom: null, weekTo: null, span: null }))).toBeNull();
    expect(stackSpanLabel(stack({ weekFrom: 0, weekTo: 3, span: 'day' }))).toBe('Dias 0–3');
  });

  it('drops an unknown cut and keeps a stack with no category or no compounds', () => {
    const bank = [
      stack({
        slug: 'a', name: 'Alpha', categories: [], risk: 'High', compounds: 0, memberSlugs: [],
      }),
      stack({
        slug: 'b', name: 'Beta', categories: ['recovery'], risk: null, summary: 'Sono',
      }),
    ];
    expect(readStackQuery({ categoria: 'nope', risco: 'Low' }, bank).categoria).toBe('');
    expect(readStackQuery({ categoria: uncategorized }, bank).categoria).toBe(uncategorized);
    const bare = narrowStacks(bank, {
      q: '', categoria: uncategorized, risco: '', faixa: '', vista: 'grade',
    });
    expect(bare.map((item) => item.slug)).toEqual(['a']);
    expect(bare[0]?.compounds).toBe(0);
    expect(narrowStacks(bank, {
      q: 'sono', categoria: '', risco: '', faixa: '', vista: 'tabela',
    }).map((item) => item.slug)).toEqual(['b']);
    expect(stackHref(
      {
        q: 'sono', categoria: '', risco: '', faixa: '', vista: 'grade',
      },
      {},
    )).toBe('/stacks?q=sono');
  });

  it('orders published risk from low to high and leaves an unknown word in place', () => {
    const order = ['High', 'Low', unrated, 'Severe', 'Moderate']
      .slice()
      .sort((left, right) => riskRank(left) - riskRank(right) || left.localeCompare(right));
    expect(order).toEqual(['Low', 'Moderate', 'High', 'Severe', unrated]);
  });
});
