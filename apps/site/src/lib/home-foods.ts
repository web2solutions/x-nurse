import type { PublicFoodSummary } from '@x-nurse/contracts';
import type { Locale } from '@x-nurse/i18n';
import { vesselOf } from '@x-nurse/ui/plate';
import type { HomeFood } from '../components/home-plate';
import { plateFoods, shelfFoods } from './food-scenes';

const SHELF = 14;

/**
 * The foods a visitor can serve on the home page: the shelf of the food guide, without what is
 * drunk from a glass. The drawing of a food is chosen by its Portuguese name.
 */
export default function homeFoods(
  foods: readonly PublicFoodSummary[],
  locale: Locale,
): HomeFood[] {
  const sources = new Map(foods.map(({ id, namePt, nameEn }) => [id, namePt ?? nameEn ?? '']));
  // The shelf ranks by the Portuguese names, so it is chosen before the names are translated.
  const shown = new Map(plateFoods(foods, locale).map((food) => [food.id, food]));
  return shelfFoods(plateFoods(foods, 'pt').filter(({ id }) => !vesselOf(sources.get(id) ?? '')), SHELF)
    .flatMap(({ id }) => {
      const food = shown.get(id);
      return food ? [{ ...food, source: sources.get(id) ?? food.name }] : [];
    });
}
