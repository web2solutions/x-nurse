import type { Metadata } from 'next';
import { requestLocale } from '../../lib/site-request-locale';
import { siteSay } from '../../lib/site-say';
import { TrainingCatalog } from '../../components/training-catalogs';
import { catalog } from '../../lib/catalog';
import { SITE_NAME } from '../../lib/seo';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const locale = await requestLocale();

  const result = await catalog.publicExerciseCatalog();
  return {
    title: siteSay(locale, 'Exercícios'),
    description: siteSay(locale, 'Explore a biblioteca pública de exercícios do X-Coach.'),
    alternates: { canonical: '/exercicios' },
    openGraph: {
      title: siteSay(locale, 'Exercícios'), description: siteSay(locale, 'Explore a biblioteca pública de exercícios do X-Coach.'), url: '/exercicios', siteName: SITE_NAME, type: 'website',
    },
    robots: result.robots === 'index' ? { index: true } : { index: false },
  };
}

export default async function Page() {
  return <TrainingCatalog kind="exercises" catalog={await catalog.publicExerciseCatalog()} />;
}
