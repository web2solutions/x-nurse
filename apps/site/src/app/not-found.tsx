import Link from 'next/link';
import { buttonVariants } from '@x-nurse/ui';
import { ArtPanel, NotFoundArt } from '../components/illustrations';
import { SiteSearch } from '../components/site-search';
import { publishedSections } from '../lib/catalog';
import { loadSearchRecords } from '../lib/search-data';

/** Real 404 (005/FR-022): not-found copy, catalog search, and catalog links. */
export default async function NotFound() {
  // Only catalogs with a published item are offered (005/FR-002): an empty one is itself a 404.
  const [sections, records] = await Promise.all([publishedSections(), loadSearchRecords()]);
  const search = sections[0]?.href;
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-center justify-center px-4 py-16 text-center sm:py-24" data-design="public-empty">
      <ArtPanel><NotFoundArt className="h-auto w-full" /></ArtPanel>
      <p className="mt-8 text-xs font-medium uppercase tracking-wider text-primary">Erro 404</p>
      <h1 className="public-display mt-2 text-3xl font-semibold tracking-tight">Página não encontrada</h1>
      <p className="mt-3 max-w-md text-muted">
        O endereço não existe ou o conteúdo foi despublicado. Busque no catálogo ou volte para
        uma das seções abaixo.
      </p>
      {search ? (
        <div className="mt-6 w-full max-w-md text-left">
          <SiteSearch records={records} variant="hero" />
        </div>
      ) : null}
      <div className="mt-6 flex flex-wrap justify-center gap-3 text-sm">
        <Link href="/" className={buttonVariants({ variant: 'outline' })}>Voltar ao início</Link>
        {sections.map((section) => (
          <Link key={section.href} href={section.href} className={buttonVariants({ variant: 'ghost' })}>{section.label}</Link>
        ))}
        <Link href="/calculadoras" className={buttonVariants({ variant: 'ghost' })}>Calculadoras</Link>
      </div>
    </main>
  );
}
