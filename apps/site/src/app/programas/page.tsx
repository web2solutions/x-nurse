import type { Metadata } from 'next';
import { TrainingCatalog } from '../../components/training-catalogs';
import { catalog } from '../../lib/catalog';
import { pageMeta } from '../../lib/seo';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const result = await catalog.publicProgramCatalog();
  return {
    ...await pageMeta(
      'Programas',
      '/programas',
      'Conheça os programas públicos de treino do X-Coach.',
    ),
    robots: result.robots === 'index' ? { index: true } : { index: false },
  };
}

export default async function Page({ searchParams }: {
  searchParams: Promise<{ faixa?: string | string[] }>;
}) {
  const { faixa } = await searchParams;
  return (
    <TrainingCatalog
      kind="programs"
      catalog={await catalog.publicProgramCatalog()}
      band={typeof faixa === 'string' ? faixa : ''}
    />
  );
}
