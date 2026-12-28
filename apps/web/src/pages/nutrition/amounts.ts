import {
  ApiFailure, type DiaryEntryView, type FoodMeasure, type FoodShelfView, type FoodView,
  type MealLogInput, type MealSlot, type NutritionDayView, type ShelfFood,
} from '@x-nurse/contracts';
import { FormatLocale, formatNumber } from '../../format';
import { say } from '../../say';
import { genericFailure, refusals, unitNames } from './copy';

export type Macro = 'protein' | 'carbohydrate' | 'fat';

export const macros: readonly Macro[] = ['protein', 'carbohydrate', 'fat'];

/** Energy of one gram, used only to size the plate. The total energy is the recorded one. */
const energyPerGram: Record<Macro, number> = { protein: 4, carbohydrate: 4, fat: 9 };

const rounded = (value: number, places: number): number => Number(value.toFixed(places));

export const finePointer = () => window.matchMedia('(pointer: fine)').matches;

/** One food waiting to be saved, with the household measures it can be counted in. */
export type BasketItem = {
  key: string;
  food: ShelfFood;
  measures: readonly FoodMeasure[];
  quantity: string;
  /** The id of one of the units of `unitsOf`. */
  unit: string;
  /** The grams came from a photo and the member did not change them yet (021/FR-011). */
  estimated?: boolean;
  /** The food came from a photo and may be another one (021/FR-010). */
  doubtful?: boolean;
};

/** A way to count a food; `native` ones go to the API as they are, the others as grams. */
export type FoodUnit = {
  id: string; label: string; grams: number; native: NativeUnit | null; other: boolean;
};

type NativeUnit = MealLogInput['items'][number]['unit'];

/** The time now, as a meal records it. */
export const clock = (): string => new Date().toTimeString().slice(0, 5);

/** The grams of one ingredient in the portions the member chose (029/FR-032). */
export function gramsAt(
  recipe: { yieldPortions: number },
  grams: number,
  portions: number,
): number {
  return Math.max(0.01, rounded((grams * portions) / recipe.yieldPortions, 2));
}

export const refOf = (food: ShelfFood) => ({ foodId: food.foodId, ownFoodId: food.ownFoodId });

export const keyOf = (food: Pick<ShelfFood, 'ownFoodId' | 'foodId' | 'name'>): string => (
  food.ownFoodId ?? food.foodId ?? food.name
);

/** The shelf without the own foods that are on their way out (029/FR-005). */
export function shelfWithout(shelf: FoodShelfView, gone: ReadonlySet<string>): FoodShelfView {
  if (gone.size === 0) {
    return shelf;
  }
  const stays = ({ ownFoodId }: { ownFoodId: string | null }) => (
    ownFoodId === null || !gone.has(ownFoodId)
  );
  return {
    ...shelf,
    recent: shelf.recent.filter(({ food }) => stays(food)),
    favorites: shelf.favorites.filter(stays),
    avoided: shelf.avoided.filter(stays),
    ownFoods: shelf.ownFoods.filter(stays),
    measures: shelf.measures.filter(stays),
  };
}

/** A catalog search result in the shape the logger picks from. */
export function pickOf(food: FoodView): ShelfFood {
  const { servingUnit: unit, servingSizeGrams: grams } = food;
  const measured = (unit === 'scoop' || unit === 'unit') && !food.servingMarkedDefault;
  return {
    foodId: food.id,
    ownFoodId: null,
    name: food.namePt ?? food.nameEn ?? '',
    brand: null,
    category: food.category,
    serving: measured && grams !== null ? { unit, grams } : null,
    per100: food.working,
    glycemicIndex: food.glycemicIndex,
    label: null,
  };
}

/** The measures of one food: the member's own first, then the published ones. */
export function measuresOf(shelf: FoodShelfView | undefined, food: ShelfFood): FoodMeasure[] {
  return (shelf?.measures ?? []).filter((measure) => (
    measure.foodId === food.foodId && measure.ownFoodId === food.ownFoodId
  ));
}

/** The items with the measures of the shelf as it is now, for foods chosen before it arrived. */
export const withMeasures = (
  shelf: FoodShelfView | undefined,
  items: readonly BasketItem[],
): readonly BasketItem[] => (shelf === undefined
  ? items : items.map((item) => ({ ...item, measures: measuresOf(shelf, item.food) })));

/** Everything a food can be counted in: its portion, household measures, and mass. */
export function unitsOf(food: ShelfFood, measures: readonly FoodMeasure[]): FoodUnit[] {
  const native = (id: NativeUnit, grams: number, other = false): FoodUnit => ({
    id, label: unitNames[id]!, grams, native: id, other,
  });
  return [
    ...(food.serving === null ? [] : [native(food.serving.unit, food.serving.grams)]),
    ...measures.map((measure) => ({
      id: `measure:${measure.id ?? measure.label}`,
      label: `${measure.label} (${formatNumber(measure.grams, measure.grams % 1 === 0 ? 0 : 1)}${say(' g)')}`,
      grams: measure.grams,
      native: null,
      other: false,
    })),
    native('g', 1),
    native('oz', 28.349523125, true),
    native('lb', 453.59237, true),
  ];
}

/** A food as it enters the basket: the given grams, one portion of it, or 100 g. */
export function newItem(
  food: ShelfFood,
  measures: readonly FoodMeasure[],
  grams?: number,
): BasketItem {
  const portion = grams === undefined && food.serving !== null;
  return {
    key: crypto.randomUUID(),
    food,
    measures,
    quantity: portion ? '1' : String(grams ?? 100),
    unit: portion ? food.serving!.unit : 'g',
  };
}

/** One food of a photo: its suggested grams are an estimate, and none is an empty field. */
export function proposedItem(
  food: ShelfFood,
  measures: readonly FoodMeasure[],
  { grams, confident }: { grams: number | null; confident: boolean },
): BasketItem {
  return {
    ...newItem(food, measures, grams ?? 0),
    quantity: grams === null ? '' : String(grams),
    estimated: grams !== null,
    doubtful: !confident,
  };
}

/** What is left of a saved meal or recipe when only a part of it is eaten (014/FR-045). */
export function portionOf(
  items: readonly { food: ShelfFood | null; grams: number }[],
  part: number,
): { food: ShelfFood; grams: number }[] {
  return items.flatMap(({ food, grams }) => (
    food === null ? [] : [{ food, grams: rounded(grams * part, 2) }]
  ));
}

const unitOf = (item: BasketItem): FoodUnit | undefined => (
  unitsOf(item.food, item.measures).find(({ id }) => id === item.unit)
);

export function gramsOf(item: BasketItem): number {
  const perUnit = unitOf(item)?.grams ?? 0;
  const quantity = Number(item.quantity);
  return Number.isFinite(quantity) ? quantity * perUnit : 0;
}

/** The amount the API records; a household measure is sent as its grams. */
export function amountOf(item: BasketItem): { quantity: number; unit: NativeUnit } {
  const native = unitOf(item)?.native ?? null;
  return native === null
    ? { quantity: rounded(gramsOf(item), 3), unit: 'g' }
    : { quantity: Number(item.quantity), unit: native };
}

export function nutrientIn(food: ShelfFood, key: string, grams: number): number {
  return ((food.per100[key] ?? 0) * grams) / 100;
}

/** The part of the plate each macronutrient fills, from 0 to 1. */
export function plateShares(consumed: Record<Macro, number>): Record<Macro, number> {
  const energy = macros.map((macro) => consumed[macro] * energyPerGram[macro]);
  const total = energy.reduce((sum, value) => sum + value, 0);
  const share = (index: number): number => (total > 0 ? energy[index]! / total : 0);
  return { protein: share(0), carbohydrate: share(1), fat: share(2) };
}

/** The day as it stays after the pending deletions (014/FR-014). */
export function dayWithout(day: NutritionDayView, gone: ReadonlySet<string>): NutritionDayView {
  const removed = day.entries.filter((entry) => gone.has(entry.id));
  if (removed.length === 0) {
    return day;
  }
  const taken = (key: string): number => (
    removed.reduce((sum, entry) => sum + (entry.nutrients[key] ?? 0), 0)
  );
  const entries = day.entries.filter((entry) => !gone.has(entry.id));
  const less = (from: NutritionDayView['consumed'], sign: 1 | -1) => ({
    calories: rounded(from.calories - sign * taken('calories'), 0),
    protein: rounded(from.protein - sign * taken('protein'), 1),
    carbohydrate: rounded(from.carbohydrate - sign * taken('carbohydrate'), 1),
    fat: rounded(from.fat - sign * taken('fat'), 1),
  });
  const consumed = less(day.consumed, 1);
  return {
    ...day,
    entries,
    consumed,
    left: day.left === null ? null : less(day.left, -1),
    nutrients: day.nutrients.flatMap((line) => {
      const known = entries.filter((entry) => typeof entry.nutrients[line.key] === 'number').length;
      return known === 0 ? [] : [{
        ...line, known, foods: entries.length, total: rounded(line.total - taken(line.key), 3),
      }];
    }),
    week: day.week.map((one) => (one.localDay === day.localDay
      ? { ...one, calories: entries.length === 0 ? null : consumed.calories }
      : one)),
  };
}

/** What is left to the target, or by how much it was passed (014/FR-005). */
export function leftText(left: number, unit: string, places: number): string {
  const amount = `${formatNumber(Math.abs(left), places)} ${unit}`;
  return left < 0 ? `${amount} ${say('acima da meta')}` : `${say('faltam')} ${amount}`;
}

/** The meal the clock suggests; the member can always choose another. */
export function slotNow(hour = new Date().getHours()): MealSlot {
  const ends: [number, MealSlot][] = [
    [10, 'breakfast'], [12, 'morning-snack'], [15, 'lunch'], [18, 'afternoon-snack'], [22, 'dinner'],
  ];
  return ends.find(([end]) => hour < end)?.[1] ?? 'supper';
}

/** Moves a calendar day written as YYYY-MM-DD. */
export function shiftDay(day: string, days: number): string {
  const date = new Date(`${day}${'T00:00:00Z'}`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function dayText(day: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(FormatLocale.tag(), { ...options, timeZone: 'UTC' })
    .format(new Date(`${day}${'T00:00:00Z'}`));
}

/** "ontem", or the short date. */
export function dayReference(day: string, open: string): string {
  return day === shiftDay(open, -1) ? say('ontem') : dayText(day, { day: '2-digit', month: '2-digit' });
}

/** Says what went wrong and, for a meal, which food stopped it. */
export function failureText(error: unknown, items: readonly { food: ShelfFood }[] = []): string {
  if (!(error instanceof ApiFailure)) {
    return say(genericFailure);
  }
  if (error.code === 'retired_ingredient') {
    return `${error.fields[0] ?? say('Um alimento')} ${say('saiu do catálogo, e a receita não foi copiada.')}`;
  }
  const at = error.fields.find((field) => field.startsWith('items.'));
  const name = at === undefined ? undefined : items[Number(at.split('.')[1])]?.food.name;
  if (error.status === 404 && name !== undefined) {
    return `${name} ${say('não está mais disponível. Remova-o para salvar os outros.')}`;
  }
  const reason = error.fields.map((field) => refusals[field]).find((text) => text !== undefined);
  if (reason === undefined) {
    return say(genericFailure);
  }
  return name === undefined ? reason : `${name}: ${reason}`;
}

export const sourcesOf = (entries: readonly DiaryEntryView[], macro: Macro) => entries
  .map((entry) => ({
    id: entry.id, name: entry.foodName ?? say('Alimento'), grams: entry.nutrients[macro] ?? 0,
  }))
  .filter((source) => source.grams > 0)
  .sort((first, second) => second.grams - first.grams);
