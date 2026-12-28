import {
  describe, expect, mock, test,
} from 'bun:test';
import type { StackSummary } from '@x-nurse/contracts';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { GlycemicValue, NamesakeNotice } from './components/food-marks';
import { SiteLocaleProvider } from './components/site-locale-provider';
import { StackList } from './components/stack-list';

mock.module('next/navigation', () => ({
  useRouter: () => ({ push: () => undefined, replace: () => undefined, prefetch: () => undefined }),
  usePathname: () => '/stacks',
  useSearchParams: () => new URLSearchParams(),
}));

const stack = (change: Partial<StackSummary>): StackSummary => ({
  slug: 'base',
  name: 'Base diária',
  categories: ['recovery'],
  risk: 'Low',
  summary: 'Resumo da base.',
  weekFrom: 1,
  weekTo: 8,
  span: 'week',
  compounds: 2,
  memberSlugs: ['bpc-157'],
  controlStack: false,
  ...change,
} as StackSummary);

describe('005/FR-030 the cards of the stack list', () => {
  const cards = (bank: StackSummary[]) => {
    const page = renderToStaticMarkup(createElement(
      SiteLocaleProvider,
      { locale: 'pt', children: createElement(StackList, { bank }) },
    ));
    return new Map([...page.matchAll(/<a [^>]*href="\/pt\/stacks\/([\w-]+)"[^>]*public-surface-hover.*?<\/a>|<a [^>]*public-surface-hover[^>]*href="\/pt\/stacks\/([\w-]+)".*?<\/a>/gsu)]
      .map(([text, first, second]) => [first ?? second, text]));
  };

  test('shows the compounds, the length, and the risk of each stack', () => {
    const shown = cards([
      stack({}),
      stack({
        slug: 'forte', name: 'Forte', risk: 'High', compounds: 1,
      }),
      stack({ slug: 'media', name: 'Média', risk: 'Moderate' }),
    ]);
    expect([...shown.keys()].sort()).toEqual(['base', 'forte', 'media']);
    expect(shown.get('base')).toContain('Resumo da base.');
    expect(shown.get('base')).toContain('compostos');
    expect(shown.get('base')).toContain('Duração');
    expect(shown.get('forte')).toContain('>composto<');
    expect(shown.get('forte')).toContain('Risco');
  });

  test('says what is missing instead of showing an empty value', () => {
    const bare = cards([stack({
      slug: 'sem-dados',
      categories: [],
      risk: null,
      summary: undefined,
      compounds: 0,
      weekFrom: null,
      weekTo: null,
      span: null,
      memberSlugs: [],
    })]).get('sem-dados');
    expect(bare).toContain('Sem categoria');
    expect(bare).toContain('Esta ficha não traz uma tabela de protocolo.');
    expect(bare).not.toContain('Duração');
    expect(bare).not.toContain('Risco');
  });
});

describe('023/FR-003 what sets a food apart in the list', () => {
  const value = (glycemicIndex: number | null, glycemicCommunity: boolean) => (
    renderToStaticMarkup(createElement(GlycemicValue, {
      food: { glycemicIndex, glycemicCommunity }, locale: 'pt',
    })));

  test('names a value of the community, and shows none that is unknown', () => {
    expect(value(null, false)).toBe('');
    expect(value(73, false)).toContain('Índice glicêmico 73');
    expect(value(73, false)).not.toContain('Comunidade');
    expect(value(73, true)).toContain('Comunidade');
    expect(renderToStaticMarkup(createElement(NamesakeNotice, { locale: 'pt' })))
      .toContain('Mesmo nome, composição diferente');
  });
});
