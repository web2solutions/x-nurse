import type { Metadata } from 'next';
import { requestLocale } from '../../../lib/site-request-locale';
import { siteSay } from '../../../lib/site-say';
import { ProgramGuidePage } from '../../../components/guides/training-guide-pages';
import { catalog } from '../../../lib/catalog';

export const dynamic = 'force-dynamic';

/** The guide follows its list: out of the search engines until the launch (005/FR-025). */
export async function generateMetadata(): Promise<Metadata> {
  const locale = await requestLocale();

  const { robots } = await catalog.publicProgramCatalog();
  return {
    title: siteSay(locale, 'Guia de programas'),
    description: siteSay(locale, 'Troque o dia e veja a barra carregar: cada série é uma anilha.'),
    alternates: { canonical: '/guia/programas' },
    robots: { index: robots === 'index' },
  };
}

export default function Page() {
  return <ProgramGuidePage />;
}
