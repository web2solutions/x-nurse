import { readableChain } from '@x-nurse/ui/residues';
import type { PackForm } from '@x-nurse/ui/scene-layout';
import type { Locale } from '@x-nurse/i18n';
import { siteSay } from './site-say';
import {
  localText, publicProductHref, type Category, type Product,
} from './catalog';
import {
  applyQuery, queryHref, routeLabel, sortLabels, type CatalogQuery,
} from './catalog-query';
import type { FoodOption } from './food-list';
import type { ItemFact } from './item-facts';
import { bandLabel, inBand } from './list-bands';
import {
  goalOf, goalsOf, ofGoal, type PeptideGoal,
} from './peptide-goals';
import {
  amountLabel, halfLifeLabel, lifeNote, statusLabel, statusNote, storageLabel, vialLabel,
  type LifeNote,
} from './peptide-words';
import { fold } from './search';

const base = '/peptideos';

/** What the opening knows of one peptide. Its texts come later, when it is in focus. */
export type PeptideRow = {
  id: string; name: string; href: string;
  goal: PeptideGoal;
  route: string;
  amount: string;
  life: LifeNote | null;
  /** The published half-life, as the catalog wrote it, for the ring of the stage. */
  halfLife: string | null;
  /** The published evidence grade; empty when the catalog publishes none. */
  grade: string;
  form: PackForm | null;
  /** The form in the words of the opening. */
  formLabel: string;
  /** The regulatory situation, in the words of the opening. */
  status: string;
  /** The same situation, short enough for a row. */
  statusNote: string;
  /** How to keep the item, when the catalog publishes it. */
  storage: string;
  /** The published summary, unless it only says the item is a card. */
  about: string;
  /** The published chain, when it can be drawn. */
  sequence: string | null;
  facts: ItemFact[];
};

const formLabels: Record<PackForm, string> = {
  vial: 'Frasco', liquid: 'Frasco', pen: 'Caneta', capsules: 'Cápsulas', cream: 'Creme', spray: 'Spray',
};

const placeholder = /ficha de referência/iu;

/** A presentation names its form. A route or purpose never establishes a package. */
const formOf = (product: Product): PackForm | null => {
  const presentation = product.facts.vialSize ?? '';
  const forms: readonly [RegExp, PackForm][] = [
    [/\bpen\b|caneta/iu, 'pen'],
    [/capsul[ae]|cápsula/iu, 'capsules'],
    [/cream|creme/iu, 'cream'],
    [/spray/iu, 'spray'],
    [/liquid|líquido|solution|solução/iu, 'liquid'],
    [/\bvial\b|frasco/iu, 'vial'],
  ];
  return forms.find(([pattern]) => pattern.test(presentation))?.[1] ?? null;
};

/** The facts a person checks before use, the ones that change what to do first. */
function factsOf(product: Product, locale: Locale): ItemFact[] {
  const { facts, index } = product;
  const chain = readableChain(index?.sequence);
  const days = facts.reconstitutedShelfDays;
  const shelf = locale === 'en' ? `Lasts ${days} days` : `Dura ${days} dias`;
  const all: [string, string | null][] = [
    ['Meia-vida', locale === 'en' ? facts.halfLife : halfLifeLabel(facts.halfLife)],
    ['Via', locale === 'en' ? facts.primaryRoute : routeLabel(facts.primaryRoute)],
    ['Situação', locale === 'en' ? facts.regulatoryStatus : statusLabel(facts.regulatoryStatus)],
    ['Como guardar', locale === 'en' ? facts.storageTemperature : storageLabel(facts.storageTemperature)],
    ['Depois de pôr a água', days ? shelf : null],
    ['Apresentação', locale === 'en' ? facts.vialSize : vialLabel(facts.vialSize)],
    ['Evidência', facts.evidenceGrade ? `${siteSay(locale, 'Grau')} ${facts.evidenceGrade}` : null],
    ['Segurança', facts.safetyGrade ? `${siteSay(locale, 'Grau')} ${facts.safetyGrade}` : null],
    ['Corrente', chain ? `${chain.length} ${locale === 'en' ? 'amino acids' : 'aminoácidos'}` : null],
  ];
  return all.filter((fact): fact is ItemFact => Boolean(fact[1]))
    .map(([label, value]) => [siteSay(locale, label), value]);
}

export function peptideRow(
  product: Product,
  categories: readonly Category[],
  locale: Locale = 'pt',
): PeptideRow {
  const goal = goalOf(product, categories, locale);
  const form = formOf(product);
  const life = lifeNote(product.facts.halfLife);
  const summary = localText(product.texts, 'summary', locale);
  return {
    id: product.slug,
    name: product.name,
    href: publicProductHref(locale, product),
    goal: { ...goal, label: siteSay(locale, goal.label) },
    route: locale === 'en' ? product.facts.primaryRoute ?? '' : routeLabel(product.facts.primaryRoute),
    amount: locale === 'en' ? product.facts.vialSize ?? '' : amountLabel(product.facts.vialSize),
    life: life && locale === 'en' ? { ...life, text: product.facts.halfLife ?? '' } : life,
    halfLife: product.facts.halfLife,
    grade: product.facts.evidenceGrade ?? '',
    form,
    formLabel: form === null ? '' : siteSay(locale, formLabels[form]),
    status: locale === 'en' ? product.facts.regulatoryStatus ?? '' : statusLabel(product.facts.regulatoryStatus),
    statusNote: locale === 'en' ? product.facts.regulatoryStatus ?? '' : statusNote(product.facts.regulatoryStatus),
    storage: (locale === 'en' ? product.facts.storageTemperature : storageLabel(product.facts.storageTemperature)) ?? '',
    about: placeholder.test(summary) ? '' : summary,
    sequence: readableChain(product.index?.sequence) ? product.index!.sequence : null,
    facts: factsOf(product, locale),
  };
}

const askedOf = (value: string | string[] | undefined): string => (
  (Array.isArray(value) ? value[0] : value) ?? ''
);

/** The order the address asked for. An empty value means the purpose order. */
export function askedOrder(value: string | string[] | undefined): string {
  const asked = askedOf(value);
  return Object.hasOwn(sortLabels, asked) ? asked : '';
}

/** The list address after a change. A filter, a search, or a new order clears focus and front. */
export function peptideHref(
  query: CatalogQuery,
  change: Partial<CatalogQuery> = {},
  asked = '',
): string {
  const frente = change.item ? '' : (change.frente ?? '');
  const href = queryHref(base, { ...query, item: '', frente }, change);
  const next = change.ordem ?? (asked === 'nome' ? 'nome' : query.ordem);
  if (next !== 'nome' || new URL(href, 'http://list').searchParams.has('ordem')) return href;
  if (asked !== 'nome' && change.ordem !== 'nome') return href;
  return `${href}${href.includes('?') ? '&' : '?'}ordem=nome`;
}

/** The parameters of the list address, for a form without JavaScript. */
export function peptideParams(query: CatalogQuery, asked = ''): [string, string][] {
  return [...new URL(peptideHref(query, {}, asked), 'http://list').searchParams];
}

/** How many peptides come before the page the address opens. */
export function peptideStart(value: string | string[] | undefined): number {
  const place = Number((Array.isArray(value) ? value[0] : value) ?? '');
  return Number.isSafeInteger(place) && place > 1 ? place - 1 : 0;
}

/** The same result, open on the page that starts after `start` peptides. */
export function peptidePageHref(query: CatalogQuery, start: number, asked = ''): string {
  const href = peptideHref(query, {}, asked);
  if (start <= 0) return href;
  return `${href}${href.includes('?') ? '&' : '?'}inicio=${start + 1}`;
}

/** The same page, with one peptide in front of the scene. */
export function peptideFrontHref(query: CatalogQuery, start: number, frente: string, asked = ''): string {
  const href = peptideHref(query, { frente }, asked);
  if (start <= 0) return href;
  return `${href}${href.includes('?') ? '&' : '?'}inicio=${start + 1}`;
}

export const peptideStages = ['objetivo', 'situacao', 'meia-vida', 'evidencia', 'uso'] as const;
export type PeptideStage = (typeof peptideStages)[number];

export const peptideStageLabels: Record<PeptideStage, string> = {
  objetivo: 'Objetivo',
  situacao: 'Situação',
  'meia-vida': 'Meia-vida',
  evidencia: 'Evidência',
  uso: 'Uso',
};

/** The stage the address names, or the purpose when it names none or one the peptide lacks. */
export function peptideStage(value: string, grade: string): PeptideStage {
  if (value === 'evidencia' && !grade) return 'objetivo';
  return peptideStages.includes(value as PeptideStage) ? value as PeptideStage : 'objetivo';
}

/** The same address, open on one stage. The purpose stays out of the address. */
export function peptideStageHref(href: string, palco: PeptideStage): string {
  const url = new URL(href, 'http://list');
  if (palco === 'objetivo') url.searchParams.delete('palco');
  else url.searchParams.set('palco', palco);
  const search = url.searchParams.toString();
  return search ? `${url.pathname}?${search}` : url.pathname;
}

export type PeptideSuggestion = {
  id: string; name: string; group: string; keywords: string;
  /** The form, the situation, and the half-life, when the catalog publishes them. */
  detail: string;
};

/** Every published peptide, for the field that completes while the visitor types. */
export function peptideSuggestions(
  products: readonly Product[],
  categories: readonly Category[],
  locale: Locale = 'pt',
): PeptideSuggestion[] {
  return products.map((product) => {
    const row = peptideRow(product, categories, locale);
    return {
      id: product.slug,
      name: product.name,
      group: row.goal.label,
      keywords: [product.index?.synonyms, ...product.profile.synonyms].filter(Boolean).join(' '),
      detail: [row.formLabel, row.statusNote, row.life?.text].filter(Boolean).join(' · '),
    };
  });
}

/** Names that start with the text come first, then a word of the name, then a synonym. */
export function suggestPeptides(
  items: readonly PeptideSuggestion[],
  text: string,
  limit = 7,
): PeptideSuggestion[] {
  const wanted = fold(text.trim());
  if (wanted === '') return [];
  const rankOf = ({ name, keywords }: PeptideSuggestion): number => {
    const own = fold(name);
    if (own.startsWith(wanted)) return 0;
    if (own.includes(wanted)) return 1;
    return fold(keywords).includes(wanted) ? 2 : -1;
  };
  return items.map((item) => ({ item, rank: rankOf(item) }))
    .filter(({ rank }) => rank >= 0)
    .sort((left, right) => (
      left.rank - right.rank || left.item.name.localeCompare(right.item.name, 'pt-BR')
    )).slice(0, limit)
    .map(({ item }) => item);
}

type Source = {
  products: Product[];
  categories: readonly Category[];
  summaryOf: (product: Product) => string;
  /** The order the address asked for. An empty value means the purpose order. */
  asked?: string;
  locale?: Locale;
};

/** The peptides of an address: its purpose, its search, and its other filters. */
export function peptidesOf(
  { products, categories, summaryOf }: Source,
  query: CatalogQuery,
): Product[] {
  const found = applyQuery(ofGoal(products, query.categoria, categories), query, null, summaryOf);
  return inBand(products, query.faixa, found);
}

/** Regulatory ordering reads the published status, never its translated display sentence. */
const useRank = (product: Product): number => {
  const status = fold(product.facts.regulatoryStatus ?? '').trim();
  if (/^(?:cosmetic ingredient|ingrediente cosmetico)(?:[,.;]|$)/u.test(status)) return 1;
  const approved = /^(?:fda-approved|approved|aprovado|existe produto aprovado pela fda)\b/u.test(status);
  if (!approved) return 3;
  if (/(?:other|different).*(?:presentation|form)|outras apresentacoes/u.test(status)) return 2;
  return 0;
};

const gradeRank = (grade: string | null): number => (grade ? 'ABCD'.indexOf(grade) : 9);

/** Purpose, then an approved product, a cosmetic ingredient, the evidence grade, and the name. */
export function inPurposeOrder(
  products: readonly Product[],
  categories: readonly Category[],
): Product[] {
  const rank = new Map(goalsOf(products, categories).map(({ key }, index) => [key, index]));
  return [...products].sort((left, right) => (
    (rank.get(goalOf(left, categories).key) ?? rank.size)
    - (rank.get(goalOf(right, categories).key) ?? rank.size)
    || useRank(left) - useRank(right)
    || gradeRank(left.facts.evidenceGrade) - gradeRank(right.facts.evidenceGrade)
    || left.name.localeCompare(right.name, 'pt-BR')
  ));
}

const unique = (values: string[]): string[] => (
  [...new Set(values.filter(Boolean))].sort((left, right) => left.localeCompare(right, 'pt-BR'))
);

/** A status written for one item only is a note; it stays on its row and page. */
const shared = (values: string[]): string[] => unique(values.filter((value, at) => (
  values.indexOf(value) !== at
)));

/**
 * Purpose, route, and status, each counting the items the search and the other filters leave, so
 * the number is what choosing it lists (005/AC-029.8).
 */
export function peptideOptions(source: Source, query: CatalogQuery): {
  goals: FoodOption[]; routes: FoodOption[]; statuses: FoodOption[];
} {
  const { products, categories } = source;
  const choice = (
    key: 'categoria' | 'via' | 'status',
    all: string,
    values: readonly { value: string; label: string }[],
    now: string,
  ): FoodOption[] => [{ value: '', label: all }, ...values].map(({ value, label }) => ({
    value,
    label,
    count: value ? peptidesOf(source, { ...query, [key]: value }).length : null,
    href: peptideHref(query, { [key]: value }, source.asked),
    chosen: value === now,
  }));
  const named = (values: string[], key: 'primaryRoute' | 'regulatoryStatus') => values.map((value) => {
    const labelOf = key === 'primaryRoute' ? routeLabel : statusLabel;
    const raw = products.find(({ facts }) => labelOf(facts[key]) === value)?.facts[key];
    return { value, label: source.locale === 'en' ? raw ?? value : value };
  });
  return {
    goals: choice('categoria', 'Todos', goalsOf(products, categories, source.locale).map(({ key, label }) => ({
      value: key, label,
    })), query.categoria),
    routes: choice('via', 'Todas', named(unique(
      products.map(({ facts }) => routeLabel(facts.primaryRoute)),
    ), 'primaryRoute'), routeLabel(query.via)),
    statuses: choice('status', 'Todas', named(shared(
      products.map(({ facts }) => statusLabel(facts.regulatoryStatus)),
    ), 'regulatoryStatus'), statusLabel(query.status)),
  };
}

export type ActiveFilter = { key: string; label: string; href: string };

/** The filters of the address that no choice of the opening shows, so none works in secret. */
export function hiddenFilters(
  {
    products, categories, asked, locale = 'pt',
  }: Source,
  query: CatalogQuery,
): ActiveFilter[] {
  const goals = goalsOf(products, categories);
  const category = goals.some(({ key }) => key === query.categoria)
    ? undefined : categories.find(({ slug }) => slug === query.categoria);
  const status = statusLabel(query.status);
  const shownStatuses = shared(products.map(({ facts }) => statusLabel(facts.regulatoryStatus)));
  const originalStatus = products.find(({ facts }) => (
    statusLabel(facts.regulatoryStatus) === status
  ))?.facts.regulatoryStatus;
  const statusText = locale === 'en' ? originalStatus ?? query.status : status;
  const all: [string, string, Partial<CatalogQuery>][] = [
    ['status', query.status && !shownStatuses.includes(status) ? statusText : '', { status: '' }],
    ['q', query.q && `“${query.q}”`, { q: '' }],
    ['categoria', (locale === 'en' ? category?.nameEn : category?.namePt) ?? '', { categoria: '' }],
    ['evidencia', query.evidencia && `${siteSay(locale, 'Evidência')} ${query.evidencia}`, { evidencia: '' }],
    ['sequencia', query.sequencia ? siteSay(locale, 'Com sequência publicada') : '', { sequencia: false }],
    ['faixa', siteSay(locale, bandLabel(products, query.faixa)), { faixa: '' }],
  ];
  return all.flatMap(([key, label, change]) => (
    label ? [{ key, label, href: peptideHref(query, change, asked) }] : []
  ));
}
