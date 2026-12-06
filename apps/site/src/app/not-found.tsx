import Link from 'next/link';
import { Search } from 'lucide-react';
import { buttonVariants } from '@x-nurse/ui';
import { ArtPanel, NotFoundArt } from '../components/illustrations';

/** Real 404 (005/FR-022): not-found copy for visitors, a catalog search, and links to the catalogs. */
export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-center justify-center px-4 py-16 text-center sm:py-24">
      <ArtPanel><NotFoundArt className="h-auto w-full" /></ArtPanel>
      <p className="mt-8 text-xs font-medium uppercase tracking-wider text-primary">Erro 404</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight">Página não encontrada</h1>
      <p className="mt-3 max-w-md text-muted">
        O endereço não existe ou o conteúdo foi despublicado. Busque no catálogo ou volte para uma das seções abaixo.
      </p>
      <form action="/peptideos" className="mt-6 flex w-full max-w-md gap-2" role="search">
        <label htmlFor="q" className="sr-only">Buscar no catálogo</label>
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
          <input id="q" name="q" placeholder="Buscar BPC-157, semaglutida, creatina…" className="h-11 w-full rounded-lg border border-input bg-surface pl-10 pr-3 text-sm placeholder:text-muted" />
        </div>
        <button type="submit" className={buttonVariants()}>Buscar</button>
      </form>
      <div className="mt-6 flex flex-wrap justify-center gap-3 text-sm">
        <Link href="/" className={buttonVariants({ variant: 'outline' })}>Voltar ao início</Link>
        <Link href="/peptideos" className={buttonVariants({ variant: 'ghost' })}>Peptídeos</Link>
        <Link href="/suplementos" className={buttonVariants({ variant: 'ghost' })}>Suplementos</Link>
        <Link href="/calculadoras" className={buttonVariants({ variant: 'ghost' })}>Calculadoras</Link>
      </div>
    </main>
  );
}
