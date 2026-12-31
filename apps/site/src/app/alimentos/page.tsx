import type { Metadata } from 'next';
import { pageMeta } from '../../lib/seo';
import { NutritionFoodIndex } from '../../components/nutrition-pages';

export const dynamic = 'force-dynamic';
export async function generateMetadata(): Promise<Metadata> {
  return pageMeta('Alimentos', '/alimentos');
}

export default function Page() {
  return <NutritionFoodIndex />;
}
