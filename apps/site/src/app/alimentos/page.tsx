import type { Metadata } from 'next';
import { pageMeta } from '../../lib/seo';
import { NutritionFoodList } from '../../components/nutrition-pages';
import type { FoodParams } from '../../lib/food-list';

export const dynamic = 'force-dynamic';
export async function generateMetadata(): Promise<Metadata> {
  return pageMeta('Alimentos', '/alimentos');
}

export default async function Page({ searchParams }: {
  searchParams: Promise<FoodParams>;
}) {
  return <NutritionFoodList params={await searchParams} />;
}
