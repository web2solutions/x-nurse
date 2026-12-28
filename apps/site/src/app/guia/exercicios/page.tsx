import type { Metadata } from 'next';
import { ExerciseGuidePage } from '../../../components/guides/training-guide-pages';
import { catalog } from '../../../lib/catalog';
import { pageMeta } from '../../../lib/seo';

export const dynamic = 'force-dynamic';

/** The guide follows its list: out of the search engines until the launch (005/FR-025). */
export async function generateMetadata(): Promise<Metadata> {
  const { robots } = await catalog.publicExerciseCatalog();
  const meta = await pageMeta(
    'Guia de exercícios',
    '/guia/exercicios',
    'Toque no músculo e veja os exercícios dele.',
  );
  return { ...meta, robots: { index: robots === 'index' } };
}

export default function Page() {
  return <ExerciseGuidePage />;
}
