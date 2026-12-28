import type { Metadata } from 'next';
import { FoodGuidePage } from '../../../components/guides/training-guide-pages';
import { catalog } from '../../../lib/catalog';
import { pageMeta } from '../../../lib/seo';

export const dynamic = 'force-dynamic';

/** The guide follows its list: out of the search engines until the launch (005/FR-025). */
export async function generateMetadata(): Promise<Metadata> {
  const launched = (await catalog.publicNutritionSitemap().catch(() => [])).length > 0;
  const meta = await pageMeta(
    'Guia de alimentos',
    '/guia/alimentos',
    'Monte o prato e veja proteína, carboidrato e gordura crescerem.',
  );
  return { ...meta, robots: { index: launched } };
}

export default function Page() {
  return <FoodGuidePage />;
}
