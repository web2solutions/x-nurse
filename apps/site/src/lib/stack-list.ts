import type { StackSummary } from '@x-nurse/contracts';
import type { Locale } from '@x-nurse/i18n';
import { siteSay } from './site-say';
import { categoryLabel } from './stack-timeline';

export const uncategorized = 'sem-categoria';
export const unrated = 'sem-risco';

const severity = ['Low', 'Moderate', 'High'];

/** Low, then Moderate, then High. Any other published word follows. An absent risk is last. */
export function riskRank(risk: string): number {
  if (risk === unrated) return severity.length + 1;
  const index = severity.indexOf(risk);
  return index === -1 ? severity.length : index;
}

export type StackViewMode = 'grade' | 'tabela';

export type StackQuery = {
  q: string;
  categoria: string;
  risco: string;
  /** A band of the list scene (005/AC-029.4); empty for all. */
  faixa: string;
  vista: StackViewMode;
};

export type StackParams = Partial<Record<keyof StackQuery, string | string[] | undefined>>;

const first = (value: string | string[] | undefined): string => (
  (Array.isArray(value) ? value[0] : value) ?? ''
).trim();

const fold = (value: string): string => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Drops a category or risk the published bank does not contain. */
export function readStackQuery(params: StackParams, bank: readonly StackSummary[]): StackQuery {
  const categoria = first(params.categoria);
  const risco = first(params.risco);
  const knownCategory = categoria === uncategorized
    ? bank.some((stack) => stack.categories.length === 0)
    : bank.some((stack) => stack.categories.includes(categoria));
  const knownRisk = risco === unrated
    ? bank.some((stack) => !stack.risk)
    : bank.some((stack) => stack.risk === risco);
  return {
    q: first(params.q),
    categoria: categoria && knownCategory ? categoria : '',
    risco: risco && knownRisk ? risco : '',
    faixa: first(params.faixa),
    vista: first(params.vista) === 'tabela' ? 'tabela' : 'grade',
  };
}

/** The list address after a filter change. The grade view stays off the URL. */
export function stackHref(query: StackQuery, change: Partial<StackQuery> = {}): string {
  const next = { ...query, ...change };
  const params = new URLSearchParams();
  if (next.q) params.set('q', next.q);
  if (next.categoria) params.set('categoria', next.categoria);
  if (next.risco) params.set('risco', next.risco);
  if (next.faixa) params.set('faixa', next.faixa);
  if (next.vista !== 'grade') params.set('vista', next.vista);
  const search = params.toString();
  return search ? `/stacks?${search}` : '/stacks';
}

/** One unit when the record uses it. A mixed record keeps the numbers and names no unit. */
export function stackSpanLabel(
  stack: Pick<StackSummary, 'weekFrom' | 'weekTo' | 'span'>,
  locale: Locale = 'pt',
): string | null {
  if (stack.weekFrom === null || stack.weekTo === null) return null;
  const range = `${stack.weekFrom}–${stack.weekTo}`;
  if (stack.span === 'week') return `${siteSay(locale, 'Semanas')} ${range}`;
  if (stack.span === 'day') return `${siteSay(locale, 'Dias')} ${range}`;
  return range;
}

const haystack = (stack: StackSummary): string => fold([
  stack.name,
  stack.summary,
  ...stack.categories.map(categoryLabel),
].join(' '));

/** Name order. Search matches the name, the summary, and the category label. */
export function narrowStacks(bank: readonly StackSummary[], query: StackQuery): StackSummary[] {
  const term = fold(query.q);
  return bank
    .filter((stack) => {
      const categoryOk = !query.categoria || (query.categoria === uncategorized
        ? stack.categories.length === 0
        : stack.categories.includes(query.categoria));
      const riskOk = !query.risco || (query.risco === unrated
        ? !stack.risk
        : stack.risk === query.risco);
      return categoryOk && riskOk && (!term || haystack(stack).includes(term));
    })
    .slice()
    .sort((left, right) => left.name.localeCompare(right.name, 'pt'));
}
