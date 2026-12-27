import type { Metadata } from 'next';
import { pageMeta } from '../../lib/seo';
import { NutritionFoodIndex } from '../../components/nutrition-pages';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = pageMeta('Alimentos', '/alimentos');

export default function Page() {
  return <NutritionFoodIndex />;
}
