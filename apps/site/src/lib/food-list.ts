import { foodCategories, type PublicFoodSummary } from '@x-nurse/contracts';
import type { Locale } from '@x-nurse/i18n';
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

/** Diets that name a pattern and do not remove a food from the list. */
export const dietsWithoutFoodCut = new Set(['jejum-intermitente', 'iifym']);

/** Published diet names from the catalog pages. An unknown slug stays as stored. */
export const dietNames: Record<string, string> = {
  cetogenica: 'Cetogênica',
  'low-carb': 'Low carb',
  mediterranea: 'Mediterrânea',
  'jejum-intermitente': 'Jejum intermitente',
  paleo: 'Paleo',
  vegana: 'Vegana',
  iifym: 'IIFYM',
  detox: 'Detox',
  dash: 'DASH',
  atkins: 'Atkins',
};

export function dietLabel(slug: string): string {
  return dietNames[slug] ?? slug;
}

/** Fold case and accents so "Ceto" matches "Cetogênica" and "Graos" matches "Grãos". */
export function foldFoodChoice(value: string): string {
  return value.trim().normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR');
}

export function foodChoiceMatches(label: string, query: string): boolean {
  const needle = foldFoodChoice(query);
  if (!needle) return true;
  return foldFoodChoice(label).includes(needle);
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

export type FoodParams = Partial<Record<keyof FoodQuery, string | string[] | undefined>>;

const knownCategories = new Set<string>(foodCategories);

const first = (value: string | string[] | undefined): string => (
  (Array.isArray(value) ? value[0] : value) ?? ''
).trim();

/** Reads the food-list URL. An unknown category is dropped, the same way the catalog drops one. */
export function readFoodQuery(params: FoodParams): FoodQuery {
  const categoria = first(params.categoria);
  const ordem = first(params.ordem);
  const glicemia = first(params.glicemia);
  const dieta = first(params.dieta);
  return {
    q: first(params.q),
    categoria: knownCategories.has(categoria) ? categoria : '',
    dieta: /^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(dieta) ? dieta : '',
    glicemia: glicemia === 'baixo' || glicemia === 'alto' ? glicemia : '',
    ordem: Object.hasOwn(foodSorts, ordem) ? ordem as FoodSort : 'nome',
    vista: first(params.vista) === 'tabela' ? 'tabela' : 'grade',
  };
}

/** The list address after a filter change. Defaults stay off the URL. */
export function foodHref(query: FoodQuery, change: Partial<FoodQuery> = {}): string {
  const next = { ...query, ...change };
  const params = new URLSearchParams();
  if (next.q) params.set('q', next.q);
  if (next.categoria) params.set('categoria', next.categoria);
  if (next.dieta) params.set('dieta', next.dieta);
  if (next.glicemia) params.set('glicemia', next.glicemia);
  if (next.ordem !== 'nome') params.set('ordem', next.ordem);
  if (next.vista !== 'grade') params.set('vista', next.vista);
  const search = params.toString();
  return search ? `/alimentos?${search}` : '/alimentos';
}

/** Portuguese name, else English, else the placeholder for a row with neither. */
export function foodTitle(food: PublicFoodSummary): string {
  return food.namePt ?? food.nameEn ?? 'Alimento';
}

export function foodShortcut(food: PublicFoodSummary, locale: Locale = 'pt'): string {
  const title = foodTitle(food);
  if (!food.duplicateName) return title;
  const detail = food.macros
    ? `${siteNumber(locale, food.macros.calories)} kcal/100 g`
    : siteSay(locale, 'composição diferente');
  return `${title} · ${detail}`;
}

/** The English name when both names exist and differ. */
export function foodOtherName(food: PublicFoodSummary): string | null {
  if (food.namePt && food.nameEn && food.namePt !== food.nameEn) return food.nameEn;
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
  if (!band || !glycemicCutoff) return true;
  if (food.glycemicIndex === null) return false;
  if (band === 'baixo') return food.glycemicIndex <= glycemicCutoff.lowMax;
  return food.glycemicIndex >= glycemicCutoff.highMin;
};

const inDiet = (food: PublicFoodSummary, diet: string): boolean => {
  if (!diet || dietsWithoutFoodCut.has(diet)) return true;
  return food.diets.includes(diet);
};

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
  query: Pick<FoodQuery, 'categoria' | 'ordem'> & Partial<Pick<FoodQuery, 'dieta' | 'glicemia'>>,
): PublicFoodSummary[] {
  return foods
    .filter((food) => !query.categoria || food.category === query.categoria)
    .filter((food) => inDiet(food, query.dieta ?? ''))
    .filter((food) => inGlycemicBand(food, query.glicemia ?? ''))
    .slice()
    .sort((left, right) => {
      if (query.ordem === 'categoria') {
        const byCategory = left.category.localeCompare(right.category, 'pt');
        if (byCategory !== 0) return byCategory;
      }
      return byMacros(query.ordem, left, right)
        || foodTitle(left).localeCompare(foodTitle(right), 'pt');
    });
}
