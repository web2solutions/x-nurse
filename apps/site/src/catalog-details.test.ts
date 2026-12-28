import { describe, expect, test } from 'bun:test';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { StackSummary } from '@x-nurse/contracts';
import { UiLocaleProvider } from '@x-nurse/ui';
import { HandlingStates } from './components/handling-states';
import { SiteLocaleProvider } from './components/site-locale-provider';
import { presentGuideScalar } from './components/guide-value';
import { shareOf, unitSuffix } from './lib/daily-reference';
import { buildSearchIndex } from './lib/search';
import { narrowStacks, readStackQuery, unrated } from './lib/stack-list';

function inPortuguese(view: ReactNode): ReactNode {
  return createElement(
    SiteLocaleProvider,
    { locale: 'pt', children: createElement(UiLocaleProvider, { locale: 'pt', children: view }) },
  );
}

describe('024/FR-006 published catalog values', () => {
  test('024/T-007 024/AC-006.2 preserves malformed values and separates absent data from zero', () => {
    ['[{', '[1,2]', '[[1]]'].forEach((text) => {
      expect(presentGuideScalar(text)).toEqual({ kind: 'text', text });
    });
    expect(presentGuideScalar('{"value":0,"forms":[],"note":null}')).toEqual({
      kind: 'list',
      items: [
        { label: 'value', value: '0' },
        { label: 'forms', value: 'Não consta no guia' },
        { label: 'note', value: 'Não consta no guia' },
      ],
    });
    expect(unitSuffix('iron')).toBe(' mg');
    expect(unitSuffix('category')).toBe('');
    expect(shareOf(1, 0)).toBe(0);
    expect(shareOf(1, -1)).toBe(0);
  });

  test('024/T-007 024/AC-006.2 filters by category and distinguishes absent risk and dates', () => {
    const first: StackSummary = {
      slug: 'base',
      name: 'Base',
      categories: ['muscle-gain'],
      risk: 'Low',
      summary: 'Published.',
      weekFrom: 1,
      weekTo: 4,
      span: 'week',
      compounds: 1,
      memberSlugs: ['bpc-157'],
      controlStack: false,
    };
    const other: StackSummary = {
      ...first,
      slug: 'outra',
      name: 'Outra',
      categories: ['endurance'],
      risk: null,
      weekFrom: null,
      weekTo: null,
    };
    const bank = [first, other];
    const byRisk = readStackQuery({ risco: unrated }, bank);
    expect(narrowStacks(bank, byRisk)).toEqual([other]);
    const byBoth = readStackQuery({ categoria: 'muscle-gain', risco: 'Low' }, bank);
    expect(narrowStacks(bank, byBoth)).toEqual([first]);
    const search = buildSearchIndex({
      products: [],
      categories: [],
      stacks: bank,
      terms: [],
    });
    const missing = search.find((entry) => entry.title === 'Outra');
    expect(missing?.href).toBe('/stacks/outra');
    expect(missing?.hint).not.toContain('null');
  });

  test('024/T-007 a partial storage note offers only documented states and no expiry date', () => {
    const blank = {
      sealed: '',
      mixed: '',
      temperature: '',
      note: '',
      why: '',
      caption: '',
      aside: '',
      minDays: null,
      maxDays: null,
    };
    const render = (values: Partial<typeof blank>) => renderToStaticMarkup(
      inPortuguese(createElement(HandlingStates, { ...blank, ...values })),
    );
    const notes = render({ aside: 'Leia o rótulo.' });
    expect(notes).toContain('Leia o rótulo.');
    expect(notes).not.toContain('<button');
    const sealed = render({ sealed: 'Embalagem original' });
    expect(sealed).toContain('Lacrado');
    expect(sealed).not.toContain('Reconstituído');
    const mixed = render({ mixed: 'Ver rótulo' });
    expect(mixed).toContain('Reconstituído');
    expect(mixed).not.toContain('Lacrado');
    expect(mixed).not.toContain('Por que este prazo');
    expect(mixed).not.toContain('type="date"');
  });
});
