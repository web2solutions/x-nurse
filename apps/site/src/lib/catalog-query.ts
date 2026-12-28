import type { Product, ProductType } from '@x-nurse/contracts';
import { readableChain } from '@x-nurse/ui/residues';
import { isKind, type KindKey } from './harm-items';
import { inObjective, isObjective, type ObjectiveKey } from './objectives';
import { statusLabel } from './peptide-words';

/**
 * Public catalog list reading (C1–C8): wide search, facets, sort and view, all kept in the URL so
 * a filtered list is a link. Every value comes from published fields; nothing is inferred from
 * free prose except the text search itself.
 */
export type CatalogQuery = {
  q: string;
  categoria: string;
  via: string;
  evidencia: string;
  status: string;
  sequencia: boolean;
  /** An objective the published scores of the item reach (005/FR-029); empty for all. */
  objetivo: ObjectiveKey | '';
  /** A band of the list scene (005/AC-029.4); empty for all. */
  faixa: string;
  /** The compound in use that harm control answers to (023/FR-016); empty for all. */
  uso: string;
  /** The kind of an item of harm control: drug, peptide, plant, or supplement; empty for all. */
  tipo: KindKey | '';
  ordem: SortKey;
  /** Cards, a table, or one block for each collateral (harm control only). */
  vista: View;
  /** The peptide the opening holds in focus (005/FR-029); empty for none. */
  item: string;
  /** The peptide in front of the list scene (005/FR-029); empty for the first of the page. */
  frente: string;
  /** The WebGL stage of the peptide list (005/FR-029); empty for the purpose. */
  palco: string;
};

export type View = 'grade' | 'tabela' | 'colateral' | 'lista';

export const harmBase = '/controle-de-danos';
export const peptideBase = '/peptideos';

/** The view of a list whose address names none: harm control is read by collateral. */
export const defaultView = (base: string): View => {
  const path = base.split('?')[0] ?? base;
  if (path === harmBase || path.endsWith('/controle-de-danos') || path.endsWith('/harm-control')) {
    return 'colateral';
  }
  if (path === peptideBase || path.endsWith('/peptideos') || path.endsWith('/peptides')) {
    return 'lista';
  }
  return 'grade';
};

export type SortKey = 'nome' | 'evidencia' | 'meia-vida' | 'massa';

export const sortLabels: Record<SortKey, string> = {
  nome: 'A–Z',
  evidencia: 'Evidência',
  'meia-vida': 'Meia-vida',
  massa: 'Massa molar',
};

export type CatalogParams = Partial<Record<keyof CatalogQuery, string | string[] | undefined>>;

const routes: Record<string, string> = {
  subcutaneous: 'Subcutânea',
  subq: 'Subcutânea',
  intramuscular: 'Intramuscular',
  im: 'Intramuscular',
  intravenous: 'Intravenosa',
  oral: 'Oral',
  nasal: 'Nasal',
  intranasal: 'Nasal',
  topical: 'Tópica',
  sublingual: 'Sublingual',
  transdermal: 'Transdérmica',
};

const frequencies: Record<string, string> = {
  'once-daily': 'Uma vez ao dia',
  'twice-daily': 'Duas vezes ao dia',
  'three-times-daily': 'Três vezes ao dia',
  'twice-weekly': 'Duas vezes por semana',
  'three-times-weekly': 'Três vezes por semana',
  weekly: 'Uma vez por semana',
  'as-needed': 'Quando necessário',
};

/** Portuguese label for a published route value; unknown values are shown as published. */
export function routeLabel(value: string | null | undefined): string {
  return routes[(value ?? '').trim().toLowerCase()] ?? value ?? '';
}

/** Portuguese label for a published dose frequency; unknown values are shown as published. */
export function frequencyLabel(value: string | null | undefined): string {
  const raw = (value ?? '').trim();
  return frequencies[raw.toLowerCase()] ?? raw;
}

const first = (value: string | string[] | undefined): string => (
  (Array.isArray(value) ? value[0] : value) ?? ''
).trim();

const isSort = (value: string): value is SortKey => Object.hasOwn(sortLabels, value);

/** The peptide list keeps the purpose list. A grade address of that list stays on it. */
const viewOf = (base: string, vista: string, own: View): View => {
  const path = base.split('?')[0] ?? base;
  const peptide = path === peptideBase || path.endsWith('/peptideos') || path.endsWith('/peptides');
  if (peptide && vista === 'grade') return own;
  if (vista === 'grade' || vista === 'tabela' || vista === own) return vista;
  return own;
};

/**
 * Reads the URL search parameters into a query, dropping unknown sort and view values. `base` is
 * the address of the list, which decides its first view.
 */
export function readQuery(params: CatalogParams, base = ''): CatalogQuery {
  const ordem = first(params.ordem);
  const objetivo = first(params.objetivo);
  const vista = first(params.vista);
  const tipo = first(params.tipo);
  const own = defaultView(base);
  return {
    q: first(params.q),
    categoria: first(params.categoria),
    via: first(params.via),
    evidencia: first(params.evidencia).toUpperCase(),
    status: first(params.status),
    sequencia: first(params.sequencia) === '1',
    objetivo: isObjective(objetivo) ? objetivo : '',
    faixa: first(params.faixa),
    uso: first(params.uso),
    tipo: isKind(tipo) ? tipo : '',
    ordem: isSort(ordem) ? ordem : 'nome',
    vista: viewOf(base, vista, own),
    item: first(params.item),
    frente: first(params.frente),
    palco: first(params.palco),
  };
}

/** The list URL for a query with some values changed; defaults are left out of the address. */
export function queryHref(
  base: string,
  query: CatalogQuery,
  change: Partial<CatalogQuery> = {},
): string {
  const next = { ...query, ...change };
  const params = new URLSearchParams();
  if (next.q) params.set('q', next.q);
  if (next.categoria) params.set('categoria', next.categoria);
  if (next.tipo) params.set('tipo', next.tipo);
  if (next.via) params.set('via', next.via);
  if (next.evidencia) params.set('evidencia', next.evidencia);
  if (next.status) params.set('status', next.status);
  if (next.sequencia) params.set('sequencia', '1');
  if (next.objetivo) params.set('objetivo', next.objetivo);
  if (next.faixa) params.set('faixa', next.faixa);
  if (next.uso) params.set('uso', next.uso);
  if (next.ordem !== 'nome') params.set('ordem', next.ordem);
  if (next.vista !== defaultView(base)) params.set('vista', next.vista);
  if (next.item) params.set('item', next.item);
  if (next.frente && !next.item) params.set('frente', next.frente);
  if (next.palco && next.palco !== 'objetivo') params.set('palco', next.palco);
  const search = params.toString();
  return search ? `${base}?${search}` : base;
}

const fold = (value: string): string => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Every published text the search term is matched against (C1). */
export function searchText(p: Product, summary: string): string {
  const { index } = p;
  return fold([
    p.name, p.slug, summary, ...p.profile.synonyms,
    index?.synonyms, index?.casNumber, index?.peptideClass, index?.mechanism,
  ].filter(Boolean).join(' \n '));
}

/** Half-life in hours from the published fact, or null when it has no number and unit. */
export function halfLifeHours(value: string | null): number | null {
  const match = /(\d+(?:[.,]\d+)?)\s*(min|minutos?|h|horas?|hours?|d|dias?|days?|semanas?|weeks?)\b/iu
    .exec(value ?? '');
  if (!match) return null;
  const amount = Number((match[1] ?? '').replace(',', '.'));
  const unit = (match[2] ?? '').toLowerCase();
  if (unit.startsWith('m')) return amount / 60;
  if (unit.startsWith('d')) return amount * 24;
  if (unit.startsWith('s') || unit.startsWith('w')) return amount * 168;
  return amount;
}

const gradeRank = (grade: string | null): number => (grade ? 'ABCD'.indexOf(grade) : 9);

const byNumber = (a: number | null, b: number | null): number => {
  if (a === null || b === null) return (a === null ? 1 : 0) - (b === null ? 1 : 0);
  return a - b;
};

const byName = (a: Product, b: Product): number => a.name.localeCompare(b.name, 'pt-BR');

const sorters: Record<SortKey, (a: Product, b: Product) => number> = {
  nome: byName,
  evidencia: (a, b) => gradeRank(a.facts.evidenceGrade) - gradeRank(b.facts.evidenceGrade)
    || byName(a, b),
  'meia-vida': (a, b) => byNumber(halfLifeHours(a.facts.halfLife), halfLifeHours(b.facts.halfLife))
    || byName(a, b),
  massa: (a, b) => byNumber(a.index?.molarMass ?? null, b.index?.molarMass ?? null) || byName(a, b),
};

export type Facet = { value: string; count: number };

const tally = (values: Array<string | null | undefined>): Facet[] => {
  const counts = new Map<string, number>();
  values.forEach((value) => {
    if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
  });
  return Array.from(counts, ([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value, 'pt-BR'));
};

/** Steroid, SARM and supply lists count chemistry, not a peptide sequence. */
export function compoundCatalog(type: ProductType): boolean {
  return type === 'steroid' || type === 'SARM' || type === 'supply';
}

/** The four numbers on a catalog hero. Peptide and supplement lists keep their own. */
export function catalogTiles(
  type: ProductType,
  products: Product[],
  categories: number,
  sequenceCount: number,
): Array<[string, number]> {
  if (compoundCatalog(type)) {
    const count = (flag: 'hasChemistry' | 'hasTrial' | 'drawsStructure') => (
      products.filter((item) => item.index?.[flag] === true).length
    );
    return [
      ['Publicados', products.length],
      ['Com química', count('hasChemistry')],
      ['Com ensaio', count('hasTrial')],
      ['Estrutura desenhada', count('drawsStructure')],
    ];
  }
  const graded = products.filter((item) => (
    ['A', 'B'].includes(item.facts.evidenceGrade ?? '')
  )).length;
  const drawn = products.filter((item) => item.index?.hasStructure).length;
  return [
    ['Categorias', categories],
    ['Evidência A ou B', graded],
    ['Com sequência', sequenceCount],
    ['Com estrutura 3D', drawn],
  ];
}

/** Facet values with their counts over the whole published list (C3). */
export function facetsOf(products: Product[]) {
  return {
    via: tally(products.map((p) => routeLabel(p.facts.primaryRoute) || null)),
    evidencia: tally(products.map((p) => p.facts.evidenceGrade))
      .sort((a, b) => a.value.localeCompare(b.value)),
    // A status written for one item only is a note, not a filter; it stays on its card and page.
    status: tally(products.map((p) => statusLabel(p.facts.regulatoryStatus) || null))
      .filter((f) => f.count > 1),
    sequencia: products.filter((p) => p.index?.sequence).length,
  };
}

/** The products a query shows, in its order. `categoryId` is the selected category, if any. */
export function applyQuery(
  products: Product[],
  query: CatalogQuery,
  categoryId: string | null,
  summaryOf: (p: Product) => string,
): Product[] {
  const term = fold(query.q);
  return products
    .filter((p) => (!categoryId || p.categoryId === categoryId)
      && (!term || searchText(p, summaryOf(p)).includes(term))
      && (!query.via || routeLabel(p.facts.primaryRoute) === routeLabel(query.via))
      && (!query.evidencia || p.facts.evidenceGrade === query.evidencia)
      && (!query.status || statusLabel(p.facts.regulatoryStatus) === statusLabel(query.status))
      && (!query.objetivo || inObjective(p, query.objetivo))
      && (!query.sequencia || Boolean(p.index?.sequence)))
    .sort(sorters[query.ordem]);
}

/** The first letter of a product name for the A–Z index; digits and symbols share "#" (C8). */
export function initialOf(name: string): string {
  const letter = fold(name).charAt(0).toUpperCase();
  return /[A-Z]/u.test(letter) ? letter : '#';
}

/** Residue count of a published sequence, or null when it is not one readable chain. */
export function residueCount(sequence: string | null | undefined): number | null {
  return readableChain(sequence)?.length ?? null;
}
