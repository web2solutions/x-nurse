import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  ArrowDownAZ, LayoutGrid, Search, SlidersHorizontal, Table2,
} from 'lucide-react';
import {
  Badge, EmptyState, PageHeader, buttonVariants, cn,
} from '@x-nurse/ui';
import {
  catalog, categoryName, localText, productHref,
  type Category, type Product, type ProductType,
} from '../lib/catalog';
import {
  applyQuery, facetsOf, initialOf, queryHref, readQuery, routeLabel, sortLabels,
  type CatalogParams, type CatalogQuery, type SortKey,
} from '../lib/catalog-query';
import { compareHref } from '../lib/compare';
import { suggestedPairs } from '../lib/editorial';
import { ProductCard, gradeVariant } from './product-card';
import { CatalogMap } from './UI/catalog-map';
import { CompareToggle, CompareTray } from './compare-tray';
import { CatalogHero } from './catalog-art';
import { bandsOf, inBand } from '../lib/list-bands';
import { hasWorld } from '../lib/domain-guides';
import { CatalogOpening } from './guides/catalog-opening';

const chip = (active: boolean) => cn(
  'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition-colors',
  active ? 'border-primary/40 bg-primary/10 text-primary' : 'border-border text-muted hover:bg-elevated',
);

/** One facet as URL links; choosing the active value again clears it (C3). */
function FacetGroup({
  title, entries, active, href,
}: {
  title: string;
  entries: Array<{ value: string; count: number; label?: string }>;
  active: string;
  href: (value: string) => string;
}) {
  if (!entries.length) return null;
  return (
    <div>
      <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted">{title}</p>
      <ul className="flex flex-wrap gap-1.5">
        {entries.map((entry) => (
          <li key={entry.value} className="max-w-full">
            <Link
              href={href(active === entry.value ? '' : entry.value)}
              className={cn(chip(active === entry.value), 'max-w-full')}
              aria-current={active === entry.value ? 'true' : undefined}
            >
              <span className="min-w-0 truncate">{entry.label ?? entry.value}</span>
              <span className="font-mono text-[11px] opacity-70">{entry.count}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

const letterId = (letter: string) => `letra-${letter === '#' ? 'num' : letter}`;

/** Table view with an A–Z jump index (C6, C8). */
function ResultsTable({ list, categories, scope }: {
  list: Product[]; categories: Category[]; scope: string;
}) {
  const firstOf = new Map<string, string>();
  list.forEach((p) => {
    const letter = initialOf(p.name);
    if (!firstOf.has(letter)) firstOf.set(letter, p.id);
  });
  return (
    <div>
      {firstOf.size > 1 ? (
        <nav aria-label="Índice de A a Z" className="mb-3 flex flex-wrap gap-1">
          {Array.from(firstOf.keys()).map((letter) => (
            <a key={letter} href={`#${letterId(letter)}`} className="grid size-8 place-items-center rounded-md border border-border font-mono text-xs text-muted hover:bg-elevated hover:text-foreground">{letter}</a>
          ))}
        </nav>
      ) : null}
      <div className="overflow-x-auto rounded-2xl border border-border">
        <table className="w-full min-w-[640px] text-left text-sm">
          <caption className="sr-only">Fichas publicadas neste recorte</caption>
          <thead className="bg-surface text-xs uppercase tracking-wider text-muted">
            <tr>
              <th scope="col" className="px-4 py-3 font-medium">Nome</th>
              <th scope="col" className="px-4 py-3 font-medium">Categoria</th>
              <th scope="col" className="px-4 py-3 font-medium">Evidência</th>
              <th scope="col" className="px-4 py-3 font-medium">Meia-vida</th>
              <th scope="col" className="px-4 py-3 font-medium">Via</th>
              <th scope="col" className="px-4 py-3 text-right font-medium">Massa (g/mol)</th>
            </tr>
          </thead>
          <tbody>
            {list.map((p) => {
              const letter = initialOf(p.name);
              const anchor = firstOf.get(letter) === p.id ? letterId(letter) : undefined;
              const mass = p.index?.molarMass;
              return (
                <tr key={p.id} id={anchor} className="scroll-mt-32 border-t border-border hover:bg-elevated/40">
                  <th scope="row" className="px-4 py-3 font-medium">
                    <span className="flex flex-wrap items-center gap-2">
                      <Link href={productHref(p)} className="hover:text-primary">{p.name}</Link>
                      <CompareToggle scope={scope} slug={p.slug} name={p.name} />
                    </span>
                    {p.index?.synonyms ? <span className="mt-0.5 block max-w-xs truncate text-xs font-normal text-muted">{p.index.synonyms}</span> : null}
                  </th>
                  <td className="px-4 py-3 text-muted">{categoryName(categories, p.categoryId) || '—'}</td>
                  <td className="px-4 py-3">{p.facts.evidenceGrade ? <Badge variant={gradeVariant(p.facts.evidenceGrade)}>{p.facts.evidenceGrade}</Badge> : <span className="text-muted">—</span>}</td>
                  <td className="px-4 py-3 text-muted">{p.facts.halfLife ?? '—'}</td>
                  <td className="px-4 py-3 text-muted">{routeLabel(p.facts.primaryRoute) || '—'}</td>
                  <td className="px-4 py-3 text-right font-mono text-muted">{mass ? mass.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) : '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const pages: Partial<Record<ProductType, {
  base: string; title: string; singular: string; description: string;
}>> = {
  peptide: {
    base: '/peptideos',
    title: 'Peptídeos',
    singular: 'peptídeo',
    description: 'Guia de leitura de cada peptídeo: dados de referência, meia-vida, reconstituição e evidência.',
  },
  steroid: {
    base: '/esteroides',
    title: 'Esteroides',
    singular: 'esteroide',
    description: 'Guia de leitura de cada esteroide: meia-vida, via, classe e ciclo descritos.',
  },
  supplement: {
    base: '/suplementos',
    title: 'Suplementos',
    singular: 'suplemento',
    description: 'Guia de leitura de cada suplemento: forma, via e uso descritos.',
  },
  SARM: {
    base: '/sarms',
    title: 'SARMs',
    singular: 'SARM',
    description: 'Guia de leitura de cada SARM: meia-vida, via, classe e frequência descritas.',
  },
  supply: {
    base: '/insumos',
    title: 'Insumos',
    singular: 'insumo',
    description: 'Guia de leitura de cada insumo: via, classe e uso descritos.',
  },
};

/** The public catalog list, read from the API on every request (005/FR-019). */
export async function CatalogPage({ type, params }: { type: ProductType; params: CatalogParams }) {
  const page = pages[type];
  if (!page) notFound();
  const { base, singular: label } = page;
  const [products, categories] = await Promise.all([
    catalog.publicProducts(type), catalog.publicCategories(),
  ]);
  // 005/FR-002, AC-002.4: a catalog with no published item has no page; its address is not-found.
  if (products.length === 0) notFound();
  const query = readQuery(params);
  const selected = categories.find((c) => c.slug === query.categoria);
  // 005/FR-008: the pairs the backoffice curated for the selected category, up to six.
  const pairs = selected ? await suggestedPairs(selected.slug) : [];
  const matched = applyQuery(products, query, selected?.id ?? null, (p) => localText(p.texts, 'summary'));
  // A band is defined by the whole list and counted in the result of the other filters.
  const bands = bandsOf(products, matched, query.faixa);
  const band = bands.find(({ key }) => key === query.faixa)?.key ?? '';
  const list = inBand(products, band, matched);
  const counts = new Map<string, number>();
  products.forEach((p) => {
    if (!p.categoryId) return;
    counts.set(p.categoryId, (counts.get(p.categoryId) ?? 0) + 1);
  });
  const shown = categories.filter((c) => counts.has(c.id));
  const facets = facetsOf(products);
  const to = (change: Partial<CatalogQuery>) => queryHref(base, query, change);
  const filtered = Boolean(query.q || selected || query.via || query.evidencia
    || query.status || query.sequencia || query.objetivo || band);
  const tiles: Array<[string, number]> = [
    ['Categorias', shown.length],
    ['Evidência A ou B', products.filter((p) => ['A', 'B'].includes(p.facts.evidenceGrade ?? '')).length],
    ['Com sequência', facets.sequencia],
    ['Com estrutura 3D', products.filter((p) => p.index?.hasStructure).length],
  ];
  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-10 lg:px-8" data-design="public-catalog">
      {hasWorld(type) ? (
        <CatalogOpening
          type={type}
          title={page.title}
          total={products.length}
          products={products}
          list={list}
          objective={query.objetivo}
          objectiveHref={(objetivo) => to({ objetivo })}
          bands={bands}
          band={band}
          bandTotal={matched.length}
          bandHref={(faixa) => to({ faixa })}
        />
      ) : (
        <>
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
                Pesquise pelo nome, sinônimo, número CAS, classe ou mecanismo, ou filtre por
                categoria, via e evidência. Cada resultado leva à ficha completa e mantém os
                dados publicados separados de qualquer registro pessoal.
              </p>
              <div className="mt-4 flex flex-wrap gap-2 text-xs text-muted">
                <span className="rounded-full border border-border bg-background/60 px-3 py-1.5">
                  {products.length} publicados
                </span>
                <span className="rounded-full border border-border bg-background/60 px-3 py-1.5">{list.length} neste recorte</span>
                {selected ? <span className="rounded-full border border-primary/30 bg-primary/10 px-3 py-1.5 text-primary">{selected.namePt}</span> : null}
              </div>
              <dl className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Números do catálogo">
                {tiles.map(([name, value]) => (
                  <div key={name} className="rounded-xl border border-border bg-background/60 px-3 py-2">
                    <dt className="text-[11px] uppercase tracking-wider text-muted">{name}</dt>
                    <dd className="public-display mt-0.5 text-xl font-semibold">{value}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <CatalogHero type={type} className="pointer-events-none hidden w-full opacity-90 lg:block" />
          </section>
        </>
      )}
      <CatalogMap
        base={base}
        total={products.length}
        entries={shown.map((category) => ({
          slug: category.slug, name: category.namePt, count: counts.get(category.id) ?? 0,
        }))}
      />
      <div className="mt-8 grid gap-8 lg:grid-cols-[260px_minmax(0,1fr)]">
        <aside aria-label="Filtros" className="public-surface h-fit min-w-0 space-y-6 p-4">
          {pairs.length ? (
            <nav aria-label="Comparações sugeridas" data-testid="suggested-pairs">
              <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted">Comparações sugeridas</p>
              <ul className="space-y-1.5">
                {pairs.slice(0, 6).map((pair) => (
                  <li key={pair.id}>
                    <Link
                      href={compareHref([pair.first.slug, pair.second.slug], base)}
                      className="block rounded-lg border border-border px-3 py-2 text-xs leading-snug text-muted hover:bg-elevated hover:text-foreground"
                    >
                      {pair.first.name} <span className="text-primary">vs</span> {pair.second.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ) : null}
          <form role="search" action={base} className="relative">
            {(['categoria', 'via', 'evidencia', 'status'] as const).map((key) => (
              query[key] ? <input key={key} type="hidden" name={key} value={query[key]} /> : null
            ))}
            {query.sequencia ? <input type="hidden" name="sequencia" value="1" /> : null}
            {band ? <input type="hidden" name="faixa" value={band} /> : null}
            {query.objetivo ? <input type="hidden" name="objetivo" value={query.objetivo} /> : null}
            {query.ordem !== 'nome' ? <input type="hidden" name="ordem" value={query.ordem} /> : null}
            {query.vista !== 'grade' ? <input type="hidden" name="vista" value={query.vista} /> : null}
            <label htmlFor="busca" className="sr-only">Buscar</label>
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
            <input id="busca" name="q" defaultValue={query.q} placeholder="Nome, sinônimo, CAS…" className="h-10 w-full rounded-lg border border-input bg-surface pl-9 pr-3 text-sm placeholder:text-muted" />
          </form>
          <div>
            <p className="mb-2 flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-muted"><SlidersHorizontal className="size-3.5" aria-hidden /> Categoria</p>
            <ul className="flex flex-wrap gap-1.5 lg:flex-col lg:gap-0.5">
              <li><Link href={to({ categoria: '' })} className={cn('block rounded-lg px-3 py-1.5 text-sm', !selected ? 'bg-primary/10 text-primary' : 'text-muted hover:bg-elevated')}>Todas</Link></li>
              {shown.map((c) => (
                <li key={c.id} className="max-w-full">
                  <Link href={to({ categoria: c.slug })} className={cn('flex justify-between gap-3 rounded-lg px-3 py-1.5 text-sm', selected?.id === c.id ? 'bg-primary/10 text-primary' : 'text-muted hover:bg-elevated')}>
                    <span className="min-w-0 break-words leading-snug">{c.namePt}</span>
                    <span className="hidden shrink-0 font-mono text-xs text-muted lg:inline">{counts.get(c.id)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <FacetGroup
            title="Evidência"
            entries={facets.evidencia.map((f) => ({ ...f, label: `Grau ${f.value}` }))}
            active={query.evidencia}
            href={(value) => to({ evidencia: value })}
          />
          <FacetGroup title="Via principal" entries={facets.via.map((f) => ({ ...f, label: routeLabel(f.value) }))} active={query.via} href={(value) => to({ via: value })} />
          <FacetGroup title="Situação regulatória" entries={facets.status} active={query.status} href={(value) => to({ status: value })} />
          {facets.sequencia ? (
            <div>
              <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted">Estrutura</p>
              <Link href={to({ sequencia: !query.sequencia })} className={chip(query.sequencia)} aria-current={query.sequencia ? 'true' : undefined}>
                Com sequência publicada
                <span className="font-mono text-[11px] opacity-70">{facets.sequencia}</span>
              </Link>
            </div>
          ) : null}
          {filtered ? (
            <Link href={queryHref(base, readQuery({}), { ordem: query.ordem, vista: query.vista })} className="block text-xs text-primary hover:underline">
              Limpar todos os filtros
            </Link>
          ) : null}
        </aside>
        <section aria-label="Resultados" className="min-w-0">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted">{list.length} {list.length === 1 ? 'item' : 'itens'}</p>
            <div className="flex flex-wrap items-center gap-3">
              <nav aria-label="Ordenar por" className="flex flex-wrap items-center gap-1.5">
                <ArrowDownAZ className="size-4 text-muted" aria-hidden />
                {(Object.keys(sortLabels) as SortKey[]).map((key) => (
                  <Link key={key} href={to({ ordem: key })} className={chip(query.ordem === key)} aria-current={query.ordem === key ? 'true' : undefined}>{sortLabels[key]}</Link>
                ))}
              </nav>
              <nav aria-label="Modo de exibição" className="flex gap-1">
                <Link href={to({ vista: 'grade' })} className={chip(query.vista === 'grade')} aria-current={query.vista === 'grade' ? 'true' : undefined}><LayoutGrid className="size-3.5" aria-hidden />Grade</Link>
                <Link href={to({ vista: 'tabela' })} className={chip(query.vista === 'tabela')} aria-current={query.vista === 'tabela' ? 'true' : undefined}><Table2 className="size-3.5" aria-hidden />Tabela</Link>
              </nav>
            </div>
          </div>
          {list.length && query.vista === 'tabela' ? <ResultsTable list={list} categories={categories} scope={type} /> : null}
          {list.length && query.vista === 'grade' ? (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{list.map((p) => (
              <div key={p.id} className="relative flex">
                <ProductCard p={p} category={categoryName(categories, p.categoryId)} />
                <CompareToggle scope={type} slug={p.slug} name={p.name} className="absolute right-3 top-[9rem]" />
              </div>
            ))}</div>
          ) : null}
          {list.length ? null : (
            <EmptyState
              icon={<Search />}
              title="Nada encontrado"
              description={`Nenhum ${label} combina com essa busca nesta categoria.`}
              action={<Link href={base} className={buttonVariants({ variant: 'outline' })}>Limpar filtros</Link>}
            />
          )}
        </section>
      </div>
      <CompareTray scope={type} base={base} />
    </main>
  );
}
