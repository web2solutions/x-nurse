import type { Metadata } from 'next';
import ListSelection from '../../lib/list-selection';
import { pageMeta } from '../../lib/seo';
import { NutritionFoodIndex } from '../../components/nutrition-pages';

export const dynamic = 'force-dynamic';
export async function generateMetadata(): Promise<Metadata> {
  return pageMeta('Alimentos', '/alimentos');
}

export default async function Page({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const selection = ListSelection.read(await searchParams);
  return <NutritionFoodIndex selection={selection} />;
}
