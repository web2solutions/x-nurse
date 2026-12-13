import type { Metadata } from 'next';
import { NutritionFoodList } from '../../components/nutrition-pages';
import type { FoodParams } from '../../lib/food-list';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Alimentos' };

export default async function Page({ searchParams }: {
  searchParams: Promise<FoodParams>;
}) {
  return <NutritionFoodList params={await searchParams} />;
}
