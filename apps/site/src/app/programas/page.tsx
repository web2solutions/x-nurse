import type { Metadata } from 'next';
import { requestLocale } from '../../lib/site-request-locale';
import { siteSay } from '../../lib/site-say';
import { TrainingCatalog } from '../../components/training-catalogs';
import { catalog } from '../../lib/catalog';
import { SITE_NAME } from '../../lib/seo';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const locale = await requestLocale();

  const result = await catalog.publicProgramCatalog();
  return {
    title: 'Programas',
    description: siteSay(locale, 'Conheça os programas públicos de treino do X-Coach.'),
    alternates: { canonical: '/programas' },
    openGraph: {
      title: 'Programas', description: siteSay(locale, 'Conheça os programas públicos de treino do X-Coach.'), url: '/programas', siteName: SITE_NAME, type: 'website',
    },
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
