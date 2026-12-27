import type { Metadata } from 'next';
import { requestLocale } from '../../../lib/site-request-locale';
import { siteSay } from '../../../lib/site-say';
import { FoodGuidePage } from '../../../components/guides/training-guide-pages';
import { catalog } from '../../../lib/catalog';

export const dynamic = 'force-dynamic';

/** The guide follows its list: out of the search engines until the launch (005/FR-025). */
export async function generateMetadata(): Promise<Metadata> {
  const locale = await requestLocale();

  const launched = (await catalog.publicNutritionSitemap().catch(() => [])).length > 0;
  return {
    title: siteSay(locale, 'Guia de alimentos'),
    description: siteSay(locale, 'Monte o prato e veja proteína, carboidrato e gordura crescerem.'),
    alternates: { canonical: '/guia/alimentos' },
    robots: { index: launched },
  };
}

export default function Page() {
  return <FoodGuidePage />;
}
