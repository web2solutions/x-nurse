import Link from 'next/link';
import { Search, SlidersHorizontal } from 'lucide-react';
import { EmptyState, PageHeader, buttonVariants, cn } from '@x-nurse/ui';
import { catalog, categoryName, type ProductType } from '../lib/catalog';
import { ProductCard } from './product-card';
import { ArtPanel, EmptyCatalogArt } from './illustrations';

/** The public catalog list, read from the API on every request (005/FR-019). */
export async function CatalogPage({ type, q, categoria }: { type: ProductType; q?: string | undefined; categoria?: string | undefined }) {
  const base = type === 'supplement' ? '/suplementos' : '/peptideos';
  const label = type === 'supplement' ? 'suplemento' : 'peptídeo';
  const [products, categories] = await Promise.all([catalog.publicProducts(type), catalog.publicCategories()]);
  const term = (q ?? '').trim().toLowerCase();
  const selected = categories.find((c) => c.slug === categoria);
  const list = products.filter((p) => (!selected || p.categoryId === selected.id)
    && (!term || p.name.toLowerCase().includes(term) || p.slug.includes(term)));
  const counts = new Map<string, number>();
  products.forEach((p) => counts.set(p.categoryId, (counts.get(p.categoryId) ?? 0) + 1));
  const shown = categories.filter((c) => counts.has(c.id));
  const href = (c?: string) => (c ? `${base}?categoria=${c}${q ? `&q=${encodeURIComponent(q)}` : ''}` : base);
  const emptyCatalog = products.length === 0;
  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-10 lg:px-8">
      <PageHeader
        eyebrow="Catálogo"
        title={type === 'supplement' ? 'Suplementos' : 'Peptídeos'}
        description={type === 'supplement' ? 'Formas, doses usuais e evidência dos suplementos mais usados.' : 'Dados de referência, meia-vida, reconstituição e evidência de cada peptídeo.'}
      />
      {emptyCatalog ? (
        // Zero published items is not a search error: illustrated empty state with a way forward.
        <section aria-label="Catálogo vazio" className="mt-10 flex flex-col items-center rounded-2xl border border-dashed border-border px-6 py-14 text-center">
          <ArtPanel><EmptyCatalogArt className="h-auto w-full" /></ArtPanel>
          <h2 className="mt-8 text-xl font-semibold">Nenhum {label} publicado ainda</h2>
          <p className="mt-2 max-w-md text-sm text-muted">
            Estamos revisando as fichas desta seção antes de publicar. Enquanto isso, explore o catálogo de peptídeos ou use as calculadoras gratuitas.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link href="/peptideos" className={buttonVariants()}>Explorar peptídeos</Link>
            <Link href="/calculadoras" className={buttonVariants({ variant: 'outline' })}>Abrir calculadoras</Link>
          </div>
        </section>
      ) : (
        <div className="mt-8 grid gap-8 lg:grid-cols-[240px_1fr]">
          <aside aria-label="Filtros" className="space-y-6">
            <form role="search" action={base} className="relative">
              {categoria ? <input type="hidden" name="categoria" value={categoria} /> : null}
              <label htmlFor="busca" className="sr-only">Buscar</label>
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
              <input id="busca" name="q" defaultValue={q} placeholder="Nome" className="h-10 w-full rounded-lg border border-input bg-surface pl-9 pr-3 text-sm placeholder:text-muted" />
            </form>
            <div>
              <p className="mb-2 flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-muted"><SlidersHorizontal className="size-3.5" aria-hidden /> Categoria</p>
              <ul className="flex flex-wrap gap-1.5 lg:flex-col lg:gap-0.5">
                <li><Link href={href()} className={cn('block rounded-lg px-3 py-1.5 text-sm', !selected ? 'bg-primary/10 text-primary' : 'text-muted hover:bg-elevated')}>Todas</Link></li>
                {shown.map((c) => (
                  <li key={c.id} className="max-w-full">
                    <Link href={href(c.slug)} className={cn('flex justify-between gap-3 rounded-lg px-3 py-1.5 text-sm', selected?.id === c.id ? 'bg-primary/10 text-primary' : 'text-muted hover:bg-elevated')}>
                      <span className="min-w-0 break-words leading-snug">{c.namePt}</span>
                      <span className="hidden shrink-0 font-mono text-xs text-muted lg:inline">{counts.get(c.id)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </aside>
          <section aria-label="Resultados">
            <p className="mb-4 text-sm text-muted">{list.length} {list.length === 1 ? 'item' : 'itens'}</p>
            {list.length ? (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{list.map((p) => <ProductCard key={p.id} p={p} category={categoryName(categories, p.categoryId)} />)}</div>
            ) : (
              <EmptyState
                icon={<Search />}
                title="Nada encontrado"
                description={`Nenhum ${label} combina com essa busca nesta categoria.`}
                action={<Link href={base} className={buttonVariants({ variant: 'outline' })}>Limpar filtros</Link>}
              />
            )}
          </section>
        </div>
      )}
    </main>
  );
}
