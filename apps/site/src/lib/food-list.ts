import { foodCategories, type PublicFoodSummary } from '@x-nurse/contracts';
import type { Locale } from '@x-nurse/i18n';
import { fold as foldFoodChoice } from './search';
import { siteNumber, siteSay } from './site-say';

export type FoodSort = 'nome' | 'categoria' | 'proteina' | 'carboidrato' | 'gordura' | 'leveza';

export const foodSorts: Record<FoodSort, string> = {
  nome: 'A–Z',
  categoria: 'Categoria',
  proteina: 'Mais proteína',
  carboidrato: 'Mais carboidrato',
  gordura: 'Mais gordura',
  leveza: 'Menos kcal',
};
export type FoodView = 'grade' | 'tabela';
export type GlycemicBand = '' | 'baixo' | 'alto';

/**
 * The diets a food can fit (023/FR-004). Intermittent fasting and flexible dieting are not here:
 * they do not leave any food out, so they cannot narrow a list.
 */
export const foodDiets: Record<string, string> = {
  atkins: 'Atkins',
  cetogenica: 'Cetogênica',
  dash: 'DASH',
  detox: 'Detox',
  'low-carb': 'Low carb',
  mediterranea: 'Mediterrânea',
  paleo: 'Paleo',
  vegana: 'Vegana',
};

export function dietLabel(slug: string): string {
  return foodDiets[slug] ?? slug;
}

/**
 * WHO Eastern Mediterranean healthy-diet guide, Box 7.2: low GI is 55 or less,
 * high GI is 70 or more. The filters stay off until a food has a published value.
 */
export const glycemicCutoff = { lowMax: 55, highMin: 70 };

export type FoodQuery = {
  q: string;
  categoria: string;
  dieta: string;
  glicemia: GlycemicBand;
  ordem: FoodSort;
  vista: FoodView;
};

export type FoodParams = Partial<Record<keyof FoodQuery | 'alimento' | 'inicio' | 'mostrar', string | string[] | undefined>>;

const knownCategories = new Set<string>(foodCategories);

const first = (value: string | string[] | undefined): string => (
  (Array.isArray(value) ? value[0] : value) ?? ''
).trim();

/** Reads the food-list URL. An unknown category or diet is dropped, as the catalog does. */
export function readFoodQuery(params: FoodParams): FoodQuery {
  const categoria = first(params.categoria);
  const ordem = first(params.ordem);
  const glicemia = first(params.glicemia);
  const dieta = first(params.dieta);
  return {
    q: first(params.q),
    categoria: knownCategories.has(categoria) ? categoria : '',
    dieta: Object.hasOwn(foodDiets, dieta) ? dieta : '',
    glicemia: glicemia === 'baixo' || glicemia === 'alto' ? glicemia : '',
    ordem: Object.hasOwn(foodSorts, ordem) ? ordem as FoodSort : 'proteina',
    vista: first(params.vista) === 'tabela' ? 'tabela' : 'grade',
  };
}

const defaults: FoodQuery = {
  q: '', categoria: '', dieta: '', glicemia: '', ordem: 'proteina', vista: 'grade',
};

/** The parameters that differ from the defaults, in the order of the address. */
export function foodParams(query: FoodQuery): [keyof FoodQuery, string][] {
  return (Object.keys(defaults) as (keyof FoodQuery)[])
    .filter((key) => query[key] !== defaults[key])
    .map((key) => [key, query[key]]);
}

/** The list address after a filter change. Defaults stay off the URL. */
export function foodHref(query: FoodQuery, change: Partial<FoodQuery> = {}): string {
  const search = new URLSearchParams(foodParams({ ...query, ...change })).toString();
  return search ? `/alimentos?${search}` : '/alimentos';
}

/** The food the address puts on the plate. A new filter leaves it, so it is not one of them. */
export function chosenFood(params: FoodParams): string {
  return first(params.alimento);
}

/** The cards and the rows come this many at a time, and more only when asked for. */
const batch = 24;

/** How many foods the cards or the table show. */
export function shownFoods(params: FoodParams): number {
  const wanted = Number(first(params.mostrar));
  return Number.isSafeInteger(wanted) && wanted > batch ? wanted : batch;
}

/** The same result with one more batch of foods. */
export function moreHref(query: FoodQuery, shown: number): string {
  const search = new URLSearchParams([...foodParams(query), ['mostrar', String(shown + batch)]]);
  return `/alimentos?${search.toString()}`;
}

/** How many foods come before the page of the list the address opens. */
export function listStart(params: FoodParams): number {
  const place = Number(first(params.inicio));
  return Number.isSafeInteger(place) && place > 1 ? place - 1 : 0;
}

/** Same-result board navigation retains the visitor's existing card expansion. */
const boardHref = (query: FoodQuery, params: FoodParams, extra: [string, string][]): string => {
  const shown = shownFoods(params);
  const search = new URLSearchParams([
    ...foodParams(query),
    ...(shown > batch ? [['mostrar', String(shown)] as [string, string]] : []),
    ...extra,
  ]).toString();
  return `/alimentos${search ? `?${search}` : ''}`;
};

/** The same list, open on the page that starts after `start` foods. */
export function pageHref(query: FoodQuery, start: number, params: FoodParams = {}): string {
  return boardHref(query, params, start > 0 ? [['inicio', String(start + 1)]] : []);
}

/** The same list with one food on the plate of the opening. */
export function plateHref(query: FoodQuery, id: string, params: FoodParams = {}): string {
  return boardHref(query, params, [['alimento', id]]);
}

/** Portuguese name, else English, else the placeholder for a row with neither. */
export function foodTitle(food: PublicFoodSummary, locale: Locale = 'pt'): string {
  return (locale === 'en' ? food.nameEn ?? food.namePt : food.namePt ?? food.nameEn)
    ?? siteSay(locale, 'Alimento');
}

export function foodShortcut(food: PublicFoodSummary, locale: Locale = 'pt'): string {
  const title = foodTitle(food, locale);
  if (!food.duplicateName) return title;
  const detail = food.macros
    ? `${siteNumber(locale, food.macros.calories)} kcal/100 g`
    : siteSay(locale, 'composição diferente');
  return `${title} · ${detail}`;
}

/** The English name when both names exist and differ. */
export function foodOtherName(food: PublicFoodSummary, locale: Locale = 'pt'): string | null {
  if (food.namePt && food.nameEn && food.namePt !== food.nameEn) {
    return locale === 'en' ? food.namePt : food.nameEn;
  }
  return null;
}

/** The language the published row does not have, when exactly one name is present. */
export function foodNameGap(food: PublicFoodSummary): 'português' | 'inglês' | null {
  if (food.namePt && !food.nameEn) return 'inglês';
  if (food.nameEn && !food.namePt) return 'português';
  return null;
}

/** Foods without the four values go last: their place is unknown, not zero. */
const byMacros = (ordem: FoodSort, left: PublicFoodSummary, right: PublicFoodSummary): number => {
  if (ordem === 'nome' || ordem === 'categoria') return 0;
  if (!left.macros || !right.macros) return Number(!left.macros) - Number(!right.macros);
  if (ordem === 'proteina') return right.macros.protein - left.macros.protein;
  if (ordem === 'carboidrato') return right.macros.carbohydrate - left.macros.carbohydrate;
  if (ordem === 'gordura') return right.macros.fat - left.macros.fat;
  return left.macros.calories - right.macros.calories;
};

const inGlycemicBand = (food: PublicFoodSummary, band: GlycemicBand): boolean => {
  if (!band) return true;
  if (food.glycemicIndex === null) return false;
  if (band === 'baixo') return food.glycemicIndex <= glycemicCutoff.lowMax;
  return food.glycemicIndex >= glycemicCutoff.highMin;
};

const inDiet = (food: PublicFoodSummary, diet: string): boolean => (
  !diet || (food.diets ?? []).includes(diet)
);

/** Milk to drink is dairy and also a drink, so it is found in both groups. */
const drunkMilk = /^(leite|leitelho|kefir)\b/iu;

export function inGroup(food: Pick<PublicFoodSummary, 'namePt' | 'category'>, group: string): boolean {
  return food.category === group
    || (group === 'Bebidas' && food.category === 'Laticínios' && drunkMilk.test(food.namePt ?? ''));
}

/** The name a group has on the page. The stored one stays in the address. */
export const groupLabel = (group: string): string => (
  group === 'Laticínios' ? 'Leite e laticínios' : group
);

type FoodFilters = Pick<FoodQuery, 'categoria'> & Partial<Pick<FoodQuery, 'dieta' | 'glicemia'>>;

const keeps = (query: FoodFilters) => (food: PublicFoodSummary): boolean => (
  (!query.categoria || inGroup(food, query.categoria))
  && inDiet(food, query.dieta ?? '')
  && inGlycemicBand(food, query.glicemia ?? '')
);

/** The foods whose names or published aliases contain the text, without accents. */
export function searchFoods(
  foods: readonly PublicFoodSummary[],
  text: string,
): readonly PublicFoodSummary[] {
  const needle = foldFoodChoice(text);
  return needle ? foods.filter((food) => (
    [food.namePt, food.nameEn, ...food.aliases].some((name) => (
      foldFoodChoice(name ?? '').includes(needle)))
  )) : foods;
}

/** Category, diet, glycemic band, and order. */
export function narrowFoods(
  foods: readonly PublicFoodSummary[],
  query: FoodFilters & Pick<FoodQuery, 'ordem'>,
  locale: Locale = 'pt',
): PublicFoodSummary[] {
  return foods
    .filter(keeps(query))
    .sort((left, right) => {
      if (query.ordem === 'categoria') {
        const byCategory = siteSay(locale, left.category)
          .localeCompare(siteSay(locale, right.category), locale);
        if (byCategory !== 0) return byCategory;
      }
      return byMacros(query.ordem, left, right)
        || foodTitle(left, locale).localeCompare(foodTitle(right, locale), locale);
    });
}

/** A choice of the list. The count is null when it narrows nothing: an order, or no filter. */
export type FoodOption = {
  value: string; label: string; count: number | null; href: string; chosen: boolean;
};

/** The last group: it holds what no other one names. */
const lastGroup = 'Outros';

const glycemicBands: Record<Exclude<GlycemicBand, ''>, string> = {
  baixo: `Baixo (até ${glycemicCutoff.lowMax})`,
  alto: `Alto (${glycemicCutoff.highMin} ou mais)`,
};

/**
 * Every group, diet, and glycemic band the bank has, in a fixed order. Each one counts the foods
 * of the search that the other filters keep, so the number is what choosing it lists (023/FR-002).
 */
export function foodOptions(
  bank: readonly PublicFoodSummary[],
  matched: readonly PublicFoodSummary[],
  query: FoodQuery,
): { groups: FoodOption[]; diets: FoodOption[]; glycemic: FoodOption[] } {
  const option = (key: 'categoria' | 'dieta' | 'glicemia', value: string, label: string): FoodOption => {
    const next = { ...query, [key]: value };
    return {
      value,
      label,
      count: value === '' ? null : matched.filter(keeps(next)).length,
      href: foodHref(next),
      chosen: query[key] === value,
    };
  };
  // Drinks may hold only milk, which is stored as dairy.
  const groups = [...new Set<string>([...bank.map(({ category }) => category), 'Bebidas'])]
    .filter((group) => bank.some((food) => inGroup(food, group)))
    .sort((left, right) => (
      Number(left === lastGroup) - Number(right === lastGroup) || left.localeCompare(right, 'pt-BR')
    ));
  const diets = Object.keys(foodDiets).filter((diet) => bank.some((food) => inDiet(food, diet)));
  const rated = bank.some(({ glycemicIndex }) => glycemicIndex !== null);
  return {
    groups: groups.map((name) => option('categoria', name, groupLabel(name))),
    diets: diets.length === 0 ? [] : [
      option('dieta', '', 'Todas'),
      ...diets.map((diet) => option('dieta', diet, dietLabel(diet))),
    ],
    glycemic: !rated ? [] : [
      option('glicemia', '', 'Qualquer índice'),
      ...Object.entries(glycemicBands).map(([band, label]) => option('glicemia', band, label)),
    ],
  };
}

/** The orders of the list. An order removes no food. */
export function foodOrders(query: FoodQuery): FoodOption[] {
  return (Object.keys(foodSorts) as FoodSort[]).map((ordem) => ({
    value: ordem,
    label: foodSorts[ordem],
    count: null,
    href: foodHref(query, { ordem }),
    chosen: query.ordem === ordem,
  }));
}

export type ActiveFoodFilter = { key: keyof FoodQuery; label: string; href: string };

/** The filters in force, each with the address without it (023/AC-002.3). */
export function activeFoodFilters(query: FoodQuery): ActiveFoodFilter[] {
  const labels: Partial<Record<keyof FoodQuery, string>> = {
    q: `Busca: ${query.q}`,
    categoria: groupLabel(query.categoria),
    dieta: `Cabe na ${dietLabel(query.dieta)}`,
    glicemia: query.glicemia ? `Índice glicêmico ${query.glicemia}` : '',
  };
  return foodParams(query).flatMap(([key]) => (labels[key] === undefined ? [] : [{
    key, label: labels[key], href: foodHref(query, { [key]: '' }),
  }]));
}

/** The address without any filter. The order and the view stay. */
export const clearFoodFilters = (query: FoodQuery): string => foodHref(query, {
  q: '', categoria: '', dieta: '', glicemia: '',
});
