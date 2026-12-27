'use client';

import { browserApi } from '../../lib/browser-api';
import { micronutrientsOf, type Micronutrients } from '../../lib/daily-reference';
import { useOnDemand } from './use-on-demand';

const read = async (id: string): Promise<Micronutrients | null> => {
  const page = await browserApi.publicFoodPage(id);
  return page && micronutrientsOf(page.fields);
};

/** Vitamins and minerals of the food on the plate. */
export function useAmounts(id: string | undefined, sent: Record<string, Micronutrients>) {
  const { value: amounts, ...rest } = useOnDemand(id, read, sent);
  return { amounts, ...rest };
}
