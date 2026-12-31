import type {
  Category, Product, PublicExerciseCatalog, PublicFoodSummary, PublicProgramCatalog, StackSummary,
} from '@x-nurse/contracts';
import type { Locale } from '@x-nurse/i18n';
import {
  categoryName, localText, productHref, publicProductHref, sectionOf,
} from './catalog';
import { routeLabel } from './catalog-query';
import type { SiteTerm } from './editorial';
import SiteLocale from './site-locale';
import { siteSay } from './site-say';
import { equipmentLabel, muscleLabel, muscleOf } from './training-scenes';

const publicHref = (path: string, locale?: Locale): string => (
  locale ? SiteLocale.publicPath(locale, path) : path
);

/** Public kinds a person can search. Pages and glossary sit beside the catalogs. */
export const searchKinds = [
  'peptide', 'steroid', 'SARM', 'supplement', 'supply', 'food', 'exercise', 'program', 'stack', 'glossario', 'pagina',
] as const;

export type SearchKind = (typeof searchKinds)[number];

export const searchKindLabel: Record<SearchKind, string> = {
  peptide: 'Peptídeo',
  steroid: 'Esteroide',
  SARM: 'SARM',
  supplement: 'Suplemento',
  supply: 'Controle de danos',
  food: 'Alimento',
  exercise: 'Exercício',
  program: 'Programa',
  stack: 'Stack',
  glossario: 'Glossário',
  pagina: 'Página',
};

export const searchKindGroup: Record<SearchKind, string> = {
  peptide: 'Peptídeos',
  steroid: 'Esteroides',
  SARM: 'SARMs',
  supplement: 'Suplementos',
  supply: 'Controle de danos',
  food: 'Alimentos',
  exercise: 'Exercícios',
  program: 'Programas',
  stack: 'Stacks',
  glossario: 'Glossário',
  pagina: 'Páginas',
};

/** One published item the header and the search page both rank. */
export type SearchRecord = {
  id: string;
  kind: SearchKind;
  title: string;
  href: string;
  hint: string;
  snippet: string;
  keywords: string;
};

const kindOrder: Array<{ kind: SearchKind; href: string; label: string }> = [
  { kind: 'peptide', href: '/peptideos', label: 'Peptídeos' },
  { kind: 'steroid', href: '/esteroides', label: 'Esteroides' },
  { kind: 'SARM', href: '/sarms', label: 'SARMs' },
  { kind: 'supplement', href: '/suplementos', label: 'Suplementos' },
  { kind: 'supply', href: '/controle-de-danos', label: 'Controle de danos' },
  { kind: 'food', href: '/alimentos', label: 'Alimentos' },
  { kind: 'stack', href: '/stacks', label: 'Stacks' },
];

export const fold = (value: string): string => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

const compact = (value: string): string => fold(value).replace(/[^a-z0-9]+/gu, '');

const clip = (value: string, max: number): string => (
  value.length > max ? value.slice(0, max) : value
);

const isKind = (value: string): value is SearchKind => (
  (searchKinds as readonly string[]).includes(value)
);

/** A kind from the address, or empty when the value is not one we publish. */
export function searchKind(value: string | undefined): SearchKind | '' {
  const raw = (value ?? '').trim();
  return isKind(raw) ? raw : '';
}

/** The search address for a query and an optional kind. */
export function searchHref(query: string, kind: SearchKind | '' = '', locale?: Locale): string {
  const params = new URLSearchParams();
  const q = query.trim();
  if (q) params.set('q', q);
  if (kind) params.set('tipo', kind);
  const search = params.toString();
  const base = publicHref('/busca', locale);
  return search ? `${base}?${search}` : base;
}

const pages: SearchRecord[] = [
  {
    id: 'pagina:calculadoras',
    kind: 'pagina',
    title: 'Calculadoras',
    href: '/calculadoras',
    hint: 'Ferramentas',
    snippet: 'Reconstituição, concentração e marcas na seringa.',
    keywords: fold('calculadora reconstituição diluição seringa dose água frasco'),
  },
  {
    id: 'pagina:guia',
    kind: 'pagina',
    title: 'Guia',
    href: '/guia',
    hint: 'Como ler as fichas',
    snippet: 'Como o catálogo organiza evidência, preparo e faixas.',
    keywords: fold('guia ficha evidência preparo'),
  },
  {
    id: 'pagina:reconstituicao',
    kind: 'pagina',
    title: 'Guia de reconstituição',
    href: '/guia/reconstituicao',
    hint: 'Preparo',
    snippet: 'Como misturar o pó com o diluente e conferir a concentração.',
    keywords: fold('reconstituição diluente água bacteriostática concentração'),
  },
  {
    id: 'pagina:glossario',
    kind: 'pagina',
    title: 'Glossário',
    href: '/glossario',
    hint: 'Termos',
    snippet: 'Palavras das fichas em linguagem simples.',
    keywords: fold('glossário termos das fichas'),
  },
];

function productRecord(
  product: Product,
  categories: Category[],
  locale?: Locale,
): SearchRecord | null {
  if (!sectionOf(product.type)) return null;
  // Every type sectionOf lists is a SearchKind; types without a public section (blend, while
  // it has no catalog page) returned above.
  const kind = product.type as SearchKind;
  const named = product.categoryId ? categoryName(categories, product.categoryId, locale ?? 'pt') : '';
  const category = named === 'Não consta no guia' || named === 'Not in the guide' ? '' : named;
  const summary = localText(product.texts, 'summary');
  const route = routeLabel(product.facts.primaryRoute);
  const grade = product.facts.evidenceGrade;
  const hint = [
    searchKindLabel[kind],
    category,
    route,
    grade ? `Evidência ${grade}` : '',
    product.facts.halfLife ? `Meia-vida ${product.facts.halfLife}` : '',
  ].filter(Boolean).join(' · ');
  const extras = [
    ...product.profile.synonyms,
    product.index?.synonyms,
    product.index?.casNumber,
    product.index?.peptideClass,
    product.profile.productClass,
    product.index?.mechanism,
    summary,
    product.facts.commonDose,
    product.facts.regulatoryStatus,
    route,
    category,
    compact(product.index?.casNumber ?? ''),
  ].filter(Boolean).join(' ');
  return {
    id: `${product.type}:${product.slug}`,
    kind,
    title: product.name,
    href: locale ? publicProductHref(locale, product) : productHref(product),
    hint,
    snippet: clip(summary, 180),
    keywords: fold(clip(extras, 700)),
  };
}

function stackRecord(stack: StackSummary, locale?: Locale): SearchRecord {
  const span = stack.weekFrom != null && stack.weekTo != null
    ? `${stack.weekFrom}–${stack.weekTo}`
    : '';
  return {
    id: `stack:${stack.slug}`,
    kind: 'stack',
    title: stack.name,
    href: publicHref(`/stacks/${stack.slug}`, locale),
    hint: ['Stack', ...stack.categories, span].filter(Boolean).join(' · '),
    snippet: clip(stack.summary, 180),
    keywords: fold([stack.summary, stack.risk, ...stack.categories].filter(Boolean).join(' ')),
  };
}

function foodRecord(food: PublicFoodSummary, locale?: Locale): SearchRecord | null {
  const title = food.namePt ?? food.nameEn ?? '';
  if (!title) return null;
  return {
    id: `food:${food.id}`,
    kind: 'food',
    title,
    href: publicHref(`/alimentos/${encodeURIComponent(food.id)}`, locale),
    hint: `Alimento · ${food.category}`,
    snippet: 'Composição descrita por 100 g.',
    keywords: fold([food.namePt, food.nameEn, food.category].flatMap((part) => (
      part ? [part] : []
    )).join(' ')),
  };
}

type ExerciseSummary = PublicExerciseCatalog['exercises'][number];
type ProgramSummary = PublicProgramCatalog['programs'][number];

/** An exercise is found by its name, its muscle, or what it is done with (005/FR-054). */
function exerciseRecord(exercise: ExerciseSummary, locale?: Locale): SearchRecord {
  const muscle = muscleOf(exercise.primaryMuscle);
  const group = muscle ? siteSay(locale ?? 'pt', muscleLabel(muscle)) : '';
  const tool = siteSay(locale ?? 'pt', equipmentLabel(exercise.equipment));
  return {
    id: `exercise:${exercise.normalizedName}`,
    kind: 'exercise',
    title: exercise.name,
    href: publicHref(`/exercicios/${encodeURIComponent(exercise.normalizedName)}`, locale),
    hint: [siteSay(locale ?? 'pt', searchKindLabel.exercise), group, tool].filter(Boolean).join(' · '),
    snippet: '',
    keywords: fold([exercise.normalizedName, exercise.primaryMuscle, group, tool].filter(Boolean).join(' ')),
  };
}

function programRecord({ id, title }: ProgramSummary, locale?: Locale): SearchRecord {
  return {
    id: `program:${id}`,
    kind: 'program',
    title,
    href: publicHref(`/programas/${encodeURIComponent(id)}`, locale),
    hint: siteSay(locale ?? 'pt', 'Programa de treino'),
    snippet: '',
    keywords: fold('programa treino'),
  };
}

function termRecord(term: SiteTerm, locale?: Locale): SearchRecord {
  return {
    id: `glossario:${term.id}`,
    kind: 'glossario',
    title: term.term,
    href: `${publicHref('/glossario', locale)}#${term.id}`,
    hint: 'Glossário',
    snippet: clip(term.text, 180),
    keywords: term.haystack,
  };
}

/** Every public row the typeahead and the search page share. */
export function buildSearchIndex(source: {
  products: Product[];
  categories: Category[];
  stacks: StackSummary[];
  terms: SiteTerm[];
  foods?: PublicFoodSummary[];
  exercises?: PublicExerciseCatalog['exercises'];
  programs?: PublicProgramCatalog['programs'];
  /** False while no guide article is published (005/FR-002): /guia stays out of the results. */
  guide?: boolean;
  locale?: Locale;
}): SearchRecord[] {
  const { locale } = source;
  return [
    ...source.products.flatMap((product) => {
      const record = productRecord(product, source.categories, locale);
      return record ? [record] : [];
    }),
    ...(source.foods ?? []).flatMap((food) => {
      const record = foodRecord(food, locale);
      return record ? [record] : [];
    }),
    ...(source.exercises ?? []).map((exercise) => exerciseRecord(exercise, locale)),
    ...(source.programs ?? []).map((program) => programRecord(program, locale)),
    ...source.stacks.map((stack) => stackRecord(stack, locale)),
    ...source.terms.map((term) => termRecord(term, locale)),
    ...pages
      .filter((page) => page.id !== 'pagina:guia' || source.guide !== false)
      .map((page) => ({ ...page, href: publicHref(page.href, locale) })),
  ];
}

const countLabel = (kind: SearchKind, total: number, locale: Locale): string => {
  if (kind === 'stack') {
    return total === 1 ? siteSay(locale, '1 combinação') : `${total} ${siteSay(locale, 'combinações')}`;
  }
  return total === 1 ? siteSay(locale, '1 ficha') : `${total} ${siteSay(locale, 'fichas')}`;
};

/**
 * Nav entries for kinds that actually have a published row, in catalog order, with their count.
 * Without a language, the entries carry the paths of the file system and the source words.
 */
export function catalogsFromRecords(
  records: SearchRecord[],
  locale?: Locale,
): Array<{ href: string; label: string; count: string }> {
  return kindOrder.flatMap(({ kind, href, label }) => {
    const total = records.filter((record) => record.kind === kind).length;
    return total === 0 ? [] : [{
      href: publicHref(href, locale),
      label: siteSay(locale ?? 'pt', label),
      count: countLabel(kind, total, locale ?? 'pt'),
    }];
  });
}

const haystackOf = (record: SearchRecord): string => (
  `${fold(record.title)}\n${record.keywords}\n${compact(record.title)}`
);

const scoreOf = (record: SearchRecord, query: string, token: string): number => {
  const title = fold(record.title);
  if (title === query) return 0;
  if (title.startsWith(query)) return 10;
  if (title.split(/[^a-z0-9]+/u).some((word) => word.startsWith(query))) return 20;
  if (title.includes(query)) return 30;
  if (title.includes(token)) return 40;
  return 50;
};

/**
 * Records whose title or published text contains every word.
 * A title match ranks ahead of a match that only lives in the rest of the ficha.
 */
export function matchSearch(
  records: SearchRecord[],
  query: string,
  kind: SearchKind | '' = '',
  limit = Number.POSITIVE_INFINITY,
): SearchRecord[] {
  const text = fold(query.trim());
  const tokens = text.split(/\s+/u).filter(Boolean);
  if (!tokens.length) return [];
  const ranked = records.flatMap((record) => {
    if (kind && record.kind !== kind) return [];
    const haystack = haystackOf(record);
    const hits = tokens.every((token) => {
      const folded = haystack.includes(token);
      const bare = compact(token);
      return folded || (bare.length > 0 && haystack.includes(bare));
    });
    if (!hits) return [];
    return [{ record, score: scoreOf(record, text, tokens[0] ?? '') }];
  });
  ranked.sort((a, b) => a.score - b.score || a.record.title.localeCompare(b.record.title, 'pt-BR'));
  return ranked.slice(0, limit).map((row) => row.record);
}
