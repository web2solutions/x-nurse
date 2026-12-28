import type { Metadata } from 'next';
import Link from 'next/link';
import { buttonVariants } from '@x-nurse/ui';
import { siteLower, siteSay } from '../../lib/site-say';
import { ArtPanel, ComingSoonArt } from '../../components/illustrations';
import { publishedSections } from '../../lib/catalog';
import { requestLocale } from '../../lib/site-request-locale';
import SiteLocale from '../../lib/site-locale';

export async function generateMetadata(): Promise<Metadata> {
  const locale = await requestLocale();
  return { title: siteSay(locale, 'Em breve'), robots: { index: false } };
}

const areas: Record<string, string> = {
  guia: 'Guia',
  glossario: 'Glossário',
  noticias: 'Notícias',
  sobre: 'Sobre',
  afiliados: 'Afiliados',
  exercicios: 'Exercícios',
  programas: 'Programas',
};

/** Designed coming-soon page (005/FR-002): honest placeholder, visually distinct from the 404. */
export default async function Page({ searchParams }: { searchParams: Promise<{ de?: string }> }) {
  const { de } = await searchParams;
  const area = de ? areas[de] : undefined;
  // Offer the first catalog that has a published item; an empty catalog is a 404 (005/FR-002).
  const locale = await requestLocale();
  const catalog = (await publishedSections())[0];
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-center justify-center px-4 py-16 text-center sm:py-24" data-design="public-coming-soon">
      <ArtPanel><ComingSoonArt className="h-auto w-full" /></ArtPanel>
      <p className="mt-8 text-xs font-medium uppercase tracking-wider text-primary">{siteSay(locale, 'Em breve')}</p>
      <h1 className="public-display mt-2 text-3xl font-semibold tracking-tight">
        {area ? `${siteSay(locale, area)} ${siteSay(locale, 'está a caminho')}` : siteSay(locale, 'Esta página está a caminho')}
      </h1>
      <p className="mt-3 max-w-md text-muted">
        {siteSay(locale, 'Estamos preparando este conteúdo com o mesmo cuidado do catálogo. Enquanto isso, explore\n        o catálogo publicado ou use as calculadoras — gratuitas e sem cadastro.')}
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        {catalog ? (
          <Link href={SiteLocale.publicPath(locale, catalog.href)} className={buttonVariants()}>
            {siteSay(locale, 'Explorar')} {siteLower(locale, siteSay(locale, catalog.label))}
          </Link>
        ) : null}
        <Link href={SiteLocale.publicPath(locale, '/calculadoras')} className={buttonVariants({ variant: 'outline' })}>{siteSay(locale, 'Abrir calculadoras')}</Link>
      </div>
    </main>
  );
}
