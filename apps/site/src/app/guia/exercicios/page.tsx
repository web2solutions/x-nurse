import type { Metadata } from 'next';
import { ExerciseGuidePage } from '../../../components/guides/training-guide-pages';
import { catalog } from '../../../lib/catalog';

export const dynamic = 'force-dynamic';

/** The guide follows its list: out of the search engines until the launch (005/FR-025). */
export async function generateMetadata(): Promise<Metadata> {
  const { robots } = await catalog.publicExerciseCatalog();
  return {
    title: 'Guia de exercícios',
    description: 'Toque no músculo e veja os exercícios dele.',
    alternates: { canonical: '/guia/exercicios' },
    robots: { index: robots === 'index' },
  };
}

export default function Page() {
  return <ExerciseGuidePage />;
}
