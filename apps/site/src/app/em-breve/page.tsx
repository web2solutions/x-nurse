import type { Metadata } from 'next';
import Link from 'next/link';
import { buttonVariants } from '@x-nurse/ui';
import { ArtPanel, ComingSoonArt } from '../../components/illustrations';

export const metadata: Metadata = { title: 'Em breve', robots: { index: false } };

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
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-center justify-center px-4 py-16 text-center sm:py-24">
      <ArtPanel><ComingSoonArt className="h-auto w-full" /></ArtPanel>
      <p className="mt-8 text-xs font-medium uppercase tracking-wider text-primary">Em breve</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight">
        {area ? `${area} está a caminho` : 'Esta página está a caminho'}
      </h1>
      <p className="mt-3 max-w-md text-muted">
        Estamos preparando este conteúdo com o mesmo cuidado do catálogo. Enquanto isso, explore os peptídeos publicados ou use as calculadoras — gratuitas e sem cadastro.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Link href="/peptideos" className={buttonVariants()}>Explorar peptídeos</Link>
        <Link href="/calculadoras" className={buttonVariants({ variant: 'outline' })}>Abrir calculadoras</Link>
      </div>
    </main>
  );
}
