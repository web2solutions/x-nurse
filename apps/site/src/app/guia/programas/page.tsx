import type { Metadata } from 'next';
import { ProgramGuidePage } from '../../../components/guides/training-guide-pages';
import { catalog } from '../../../lib/catalog';
import { pageMeta } from '../../../lib/seo';

export const dynamic = 'force-dynamic';

/** The guide follows its list: out of the search engines until the launch (005/FR-025). */
export async function generateMetadata(): Promise<Metadata> {
  const { robots } = await catalog.publicProgramCatalog();
  const meta = await pageMeta(
    'Guia de programas',
    '/guia/programas',
    'Troque o dia e veja a barra carregar: cada série é uma anilha.',
  );
  return { ...meta, robots: { index: robots === 'index' } };
}

export default function Page() {
  return <ProgramGuidePage />;
}
