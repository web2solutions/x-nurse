import type { Metadata } from 'next';
import { requestLocale } from '../../../lib/site-request-locale';
import { siteSay } from '../../../lib/site-say';
import { ExerciseGuidePage } from '../../../components/guides/training-guide-pages';
import { catalog } from '../../../lib/catalog';

export const dynamic = 'force-dynamic';

/** The guide follows its list: out of the search engines until the launch (005/FR-025). */
export async function generateMetadata(): Promise<Metadata> {
  const locale = await requestLocale();

  const { robots } = await catalog.publicExerciseCatalog();
  return {
    title: siteSay(locale, 'Guia de exercícios'),
    description: siteSay(locale, 'Toque no músculo e veja os exercícios dele.'),
    alternates: { canonical: '/guia/exercicios' },
    robots: { index: robots === 'index' },
  };
}

export default function Page() {
  return <ExerciseGuidePage />;
}
