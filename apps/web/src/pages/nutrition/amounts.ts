import {
  ApiFailure, type DiaryEntryView, type FoodView, type MealSlot, type NutritionDayView,
  type ShelfFood,
} from '@x-nurse/contracts';
import { genericFailure, refusals } from './copy';

export type Macro = 'protein' | 'carbohydrate' | 'fat';

export const macros: readonly Macro[] = ['protein', 'carbohydrate', 'fat'];

/** Energy of one gram, used only to size the plate. The total energy is the recorded one. */
const energyPerGram: Record<Macro, number> = { protein: 4, carbohydrate: 4, fat: 9 };

const massUnits: Record<string, number> = { g: 1, oz: 28.349523125, lb: 453.59237 };

/** One food waiting to be saved. */
export type BasketItem = {
  key: string; food: ShelfFood; quantity: string; unit: 'g' | 'oz' | 'lb' | 'scoop' | 'unit';
};

export const refOf = (food: ShelfFood) => ({ foodId: food.foodId, ownFoodId: food.ownFoodId });

export const keyOf = (food: ShelfFood): string => food.ownFoodId ?? food.foodId ?? food.name;

export const photoOf = (category: string | null): string | null => {
  const files: Record<string, string> = {
    Carnes: 'carnes',
    Laticínios: 'laticinios',
    Grãos: 'graos',
    Frutas: 'frutas',
    Vegetais: 'vegetais',
    Leguminosas: 'leguminosas',
    Oleaginosas: 'oleaginosas',
    'Óleos e Gorduras': 'oleos',
    Bebidas: 'bebidas',
    Doces: 'doces',
    'Frutos do Mar': 'frutos-do-mar',
    Outros: 'outros',
  };
  const file = category === null ? undefined : files[category];
  return file === undefined ? null : `/food/${file}.jpg`;
};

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
  };
}

export function gramsOf(item: BasketItem): number {
  const perUnit = massUnits[item.unit] ?? item.food.serving?.grams ?? 0;
  const quantity = Number(item.quantity);
  return Number.isFinite(quantity) ? quantity * perUnit : 0;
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

const rounded = (value: number, places: number): number => Number(value.toFixed(places));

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

/** The meal the clock suggests; the member can always choose another. */
export function slotNow(hour = new Date().getHours()): MealSlot {
  const ends: [number, MealSlot][] = [
    [10, 'breakfast'], [12, 'morning-snack'], [15, 'lunch'], [18, 'afternoon-snack'], [22, 'dinner'],
  ];
  return ends.find(([end]) => hour < end)?.[1] ?? 'supper';
}

/** Moves a calendar day written as YYYY-MM-DD. */
export function shiftDay(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function dayText(day: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat('pt-BR', { ...options, timeZone: 'UTC' })
    .format(new Date(`${day}T00:00:00Z`));
}

/** "ontem", or the short date. */
export function dayReference(day: string, open: string): string {
  return day === shiftDay(open, -1) ? 'ontem' : dayText(day, { day: '2-digit', month: '2-digit' });
}

/** Says what went wrong and, for a meal, which food stopped it. */
export function failureText(error: unknown, items: readonly { food: ShelfFood }[] = []): string {
  if (!(error instanceof ApiFailure)) {
    return genericFailure;
  }
  const at = error.fields.find((field) => field.startsWith('items.'));
  const name = at === undefined ? undefined : items[Number(at.split('.')[1])]?.food.name;
  if (error.status === 404 && name !== undefined) {
    return `${name} não está mais disponível. Remova-o para salvar os outros.`;
  }
  const reason = error.fields.map((field) => refusals[field]).find((text) => text !== undefined);
  if (reason === undefined) {
    return genericFailure;
  }
  return name === undefined ? reason : `${name}: ${reason}`;
}

export const sourcesOf = (entries: readonly DiaryEntryView[], macro: Macro) => entries
  .map((entry) => ({
    id: entry.id, name: entry.foodName ?? 'Alimento', grams: entry.nutrients[macro] ?? 0,
  }))
  .filter((source) => source.grams > 0)
  .sort((first, second) => second.grams - first.grams);
