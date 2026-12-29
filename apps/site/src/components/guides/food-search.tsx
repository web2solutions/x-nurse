'use client';

import { openPage, useAddress } from '../../lib/address';
import {
  foodHref, foodParams, plateHref, type FoodQuery,
} from '../../lib/food-list';
import { suggestFoods, type FoodSuggestion } from '../../lib/food-suggestions';
import SiteLocale from '../../lib/site-locale';
import { useSiteLocale } from '../site-locale-provider';
import { ListSearch } from './list-search';

/** The search of the food list (023/FR-002). A chosen food goes to the plate. */
export function FoodSearch({ query, foods }: { query: FoodQuery; foods: FoodSuggestion[] }) {
  const locale = useSiteLocale();
  const params = useAddress();
  const go = (href: string) => openPage(SiteLocale.publicHref(locale, href));
  return (
    <ListSearch
      action={SiteLocale.publicPath(locale, '/alimentos')}
      noun="alimento"
      example="frango"
      value={query.q}
      hidden={foodParams({ ...query, q: '' })}
      suggest={(text) => suggestFoods(foods, text)}
      onChoose={(id) => go(plateHref(query, id, params))}
      onText={(q) => go(foodHref(query, { q }))}
    />
  );
}
