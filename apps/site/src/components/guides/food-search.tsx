'use client';

import { useRouter } from 'next/navigation';
import {
  foodHref, foodParams, plateHref, type FoodQuery,
} from '../../lib/food-list';
import { suggestFoods, type FoodSuggestion } from '../../lib/food-suggestions';
import { ListSearch } from './list-search';

/** The search of the food list (023/FR-002). A chosen food goes to the plate. */
export function FoodSearch({ query, foods }: { query: FoodQuery; foods: FoodSuggestion[] }) {
  const router = useRouter();
  const go = (href: string) => router.push(href, { scroll: false });
  return (
    <ListSearch
      action="/alimentos"
      noun="alimento"
      example="frango"
      value={query.q}
      hidden={foodParams({ ...query, q: '' })}
      suggest={(text) => suggestFoods(foods, text)}
      onChoose={(id) => go(plateHref(query, id))}
      onText={(q) => go(foodHref(query, { q }))}
    />
  );
}
