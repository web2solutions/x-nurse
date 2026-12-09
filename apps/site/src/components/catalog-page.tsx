import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Search, SlidersHorizontal } from 'lucide-react';
import {
  EmptyState, PageHeader, buttonVariants, cn,
} from '@x-nurse/ui';
import { catalog, categoryName, type ProductType } from '../lib/catalog';
import { ProductCard } from './product-card';
import { CatalogMap } from './UI/catalog-map';
import { MoleculeArt } from './illustrations';

const pages: Partial<Record<ProductType, {
  base: string; title: string; singular: string; description: string;
}>> = {
  peptide: {
    base: '/peptideos',
    title: 'Peptídeos',
    singular: 'peptídeo',
    description: 'Dados de referência, meia-vida, reconstituição e evidência de cada peptídeo.',
  },
  steroid: {
    base: '/esteroides',
    title: 'Esteroides',
    singular: 'esteroide',
    description: 'Fichas de referência. Meia-vida, via e classe. Não é prescrição nem oferta de dose.',
  },
  supplement: {
    base: '/suplementos',
    title: 'Suplementos',
    singular: 'suplemento',
    description: 'Formas, uso descrito e evidência dos suplementos publicados.',
  },
};

/** The public catalog list, read from the API on every request (005/FR-019). */
export async function CatalogPage({ type, q, categoria }: {
  type: ProductType; q?: string | undefined; categoria?: string | undefined;
}) {
  const page = pages[type];
  if (!page) notFound();
  const { base, singular: label } = page;
  const [products, categories] = await Promise.all([
    catalog.publicProducts(type), catalog.publicCategories(),
  ]);
  // 005/FR-002, AC-002.4: a catalog with no published item has no page; its address is not-found.
  if (products.length === 0) notFound();
  const term = (q ?? '').trim().toLowerCase();
  const selected = categories.find((c) => c.slug === categoria);
  const list = products.filter((p) => (!selected || p.categoryId === selected.id)
    && (!term || p.name.toLowerCase().includes(term) || p.slug.includes(term)
      || p.profile.synonyms.some((synonym) => synonym.toLowerCase().includes(term))));
  const counts = new Map<string, number>();
  products.forEach((p) => {
    if (!p.categoryId) return;
    counts.set(p.categoryId, (counts.get(p.categoryId) ?? 0) + 1);
  });
  const shown = categories.filter((c) => counts.has(c.id));
  const href = (c?: string) => (c ? `${base}?categoria=${c}${q ? `&q=${encodeURIComponent(q)}` : ''}` : base);
  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-10 lg:px-8" data-design="public-catalog">
      <PageHeader
        eyebrow="Catálogo"
        title={page.title}
        description={page.description}
      />
      <section className="public-hero mt-8 grid items-center gap-5 overflow-hidden p-5 sm:p-7 lg:grid-cols-[1fr_240px]" aria-label="Orientação do catálogo">
        <div className="relative z-10">
          <p className="public-kicker">Leitura por contexto</p>
          <h2 className="public-display mt-2 text-xl font-semibold sm:text-2xl">Escolha uma ficha para começar.</h2>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
            Pesquise pelo nome ou filtre por categoria. Cada resultado leva à ficha completa
            e mantém os dados publicados separados de qualquer registro pessoal.
          </p>
          <div className="mt-4 flex flex-wrap gap-2 text-xs text-muted">
            <span className="rounded-full border border-border bg-background/60 px-3 py-1.5">
              {products.length} publicados
            </span>
            <span className="rounded-full border border-border bg-background/60 px-3 py-1.5">{list.length} neste recorte</span>
            {selected ? <span className="rounded-full border border-primary/30 bg-primary/10 px-3 py-1.5 text-primary">{selected.namePt}</span> : null}
          </div>
        </div>
        <MoleculeArt className="pointer-events-none hidden w-full opacity-80 lg:block" />
      </section>
      <CatalogMap
        base={base}
        total={products.length}
        entries={shown.map((category) => ({
          slug: category.slug, name: category.namePt, count: counts.get(category.id) ?? 0,
        }))}
      />
      <div className="mt-8 grid gap-8 lg:grid-cols-[240px_1fr]">
        <aside aria-label="Filtros" className="public-surface h-fit space-y-6 p-4">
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
    </main>
  );
}
