import type { Metadata } from 'next';
import { buttonVariants } from '@x-nurse/ui';
import Link from '../../components/page-link';
import { ArtPanel, ComingSoonArt } from '../../components/illustrations';
import { ComingArea } from '../../components/coming-area';
import { publishedSections } from '../../lib/catalog';

export const metadata: Metadata = { title: 'Em breve', robots: { index: false } };

/** Designed coming-soon page (005/FR-002): honest placeholder, visually distinct from the 404. */
export default async function Page() {
  // Offer the first catalog that has a published item; an empty catalog is a 404 (005/FR-002).
  const catalog = (await publishedSections())[0];
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-center justify-center px-4 py-16 text-center sm:py-24" data-design="public-coming-soon">
      <ArtPanel><ComingSoonArt className="h-auto w-full" /></ArtPanel>
      <p className="mt-8 text-xs font-medium uppercase tracking-wider text-primary">Em breve</p>
      <h1 className="public-display mt-2 text-3xl font-semibold tracking-tight">
        <ComingArea />
      </h1>
      <p className="mt-3 max-w-md text-muted">
        Estamos preparando este conteúdo com o mesmo cuidado do catálogo. Enquanto isso, explore
        o catálogo publicado ou use as calculadoras — gratuitas e sem cadastro.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        {catalog ? (
          <Link href={catalog.href} className={buttonVariants()}>
            Explorar {catalog.label.toLowerCase()}
          </Link>
        ) : null}
        <Link href="/calculadoras" className={buttonVariants({ variant: 'outline' })}>Abrir calculadoras</Link>
      </div>
    </main>
  );
}
