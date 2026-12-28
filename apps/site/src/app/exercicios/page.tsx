import type { Metadata } from 'next';
import { TrainingCatalog } from '../../components/training-catalogs';
import { catalog } from '../../lib/catalog';
import { pageMeta } from '../../lib/seo';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const result = await catalog.publicExerciseCatalog();
  return {
    ...await pageMeta(
      'Exercícios',
      '/exercicios',
      'Explore a biblioteca pública de exercícios do X-Coach.',
    ),
    robots: result.robots === 'index' ? { index: true } : { index: false },
  };
}

export default async function Page() {
  return <TrainingCatalog kind="exercises" catalog={await catalog.publicExerciseCatalog()} />;
}
