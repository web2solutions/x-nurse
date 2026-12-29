'use client';

import type { ProductClass, ComparisonPairView, StackSummary } from '@x-nurse/contracts';
import type { Locale } from '@x-nurse/i18n';
import { notFound } from 'next/navigation';
import {
  ArrowDownAZ, LayoutGrid, List, ListTree, Search, SlidersHorizontal, Table2,
} from 'lucide-react';
import {
  Badge, EmptyState, PageHeader, buttonVariants, cn,
} from '@x-nurse/ui';
import Link from './page-link';
import { siteNumber, siteSay } from '../lib/site-say';
import {
  categoryName, localText, publicProductHref,
  type Category, type Product, type ProductType,
} from '../lib/catalog';
import {
  applyQuery, catalogTiles, compoundCatalog, defaultView, facetsOf, initialOf, queryHref, readQuery,
  routeLabel, sortLabels,
  type CatalogQuery, type SortKey,
} from '../lib/catalog-query';
import { compareHref } from '../lib/compare';
import { useAddress } from '../lib/address';
import { ProductCard, gradeVariant } from './product-card';
import { CatalogMap } from './UI/catalog-map';
import { CompareToggle, CompareTray } from './compare-tray';
import { CatalogHero } from './catalog-art';
import { bandsOf, inBand } from '../lib/list-bands';
import { halfLifeLabel } from '../lib/peptide-words';
import { categoriesOf } from '../lib/peptide-goals';
import {
  askedOrder, inPurposeOrder, peptideHref, peptidesOf,
} from '../lib/peptide-list';
import { harmOf } from '../lib/harm-use';
import { harmSignals } from '../lib/compound-scenes';
import { CollateralGroups, CollateralIndex } from './guides/collateral-groups';
import {
  kindNames, substanceKind, type HarmCatalog, type KindKey,
} from '../lib/harm-items';
import { hasWorld } from '../lib/domain-guides';
import { PeptideOpening } from './guides/peptide-opening';
import { CatalogOpening, HarmOpening } from './guides/catalog-opening';
import { useSiteLocale } from './site-locale-provider';
import SiteLocale from '../lib/site-locale';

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
function ResultsTable({
  list, categories, scope, classes, locale,
}: {
  list: Product[]; categories: Category[]; scope: ProductType; classes: readonly ProductClass[];
  locale: Locale;
}) {
  const firstOf = new Map<string, string>();
  list.forEach((p) => {
    const letter = initialOf(p.name);
    if (!firstOf.has(letter)) firstOf.set(letter, p.id);
  });
  return (
    <div>
      {firstOf.size > 1 ? (
        <nav aria-label={siteSay(locale, 'Índice de A a Z')} className="mb-3 flex flex-wrap gap-1">
          {Array.from(firstOf.keys()).map((letter) => (
            <a key={letter} href={`#${letterId(letter)}`} className="grid size-8 place-items-center rounded-md border border-border font-mono text-xs text-muted hover:bg-elevated hover:text-foreground">{letter}</a>
          ))}
        </nav>
      ) : null}
      <div className="overflow-x-auto rounded-2xl border border-border">
        <table className="w-full min-w-[640px] text-left text-sm">
          <caption className="sr-only">{siteSay(locale, 'Fichas publicadas neste recorte')}</caption>
          <thead className="bg-surface text-xs uppercase tracking-wider text-muted">
            <tr>
              <th scope="col" className="px-4 py-3 font-medium">{siteSay(locale, 'Nome')}</th>
              <th scope="col" className="px-4 py-3 font-medium">{siteSay(locale, 'Categoria')}</th>
              <th scope="col" className="px-4 py-3 font-medium">{siteSay(locale, 'Evidência')}</th>
              <th scope="col" className="px-4 py-3 font-medium">{siteSay(locale, 'Meia-vida')}</th>
              <th scope="col" className="px-4 py-3 font-medium">{siteSay(locale, 'Via')}</th>
              <th scope="col" className="px-4 py-3 text-right font-medium">{siteSay(locale, 'Massa (g/mol)')}</th>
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
                      <Link href={publicProductHref(locale, p)} className="hover:text-primary">{p.name}</Link>
                      {p.type === scope ? <CompareToggle scope={scope} slug={p.slug} name={p.name} /> : <Badge variant="secondary">{siteSay(locale, substanceKind(p, classes))}</Badge>}
                    </span>
                    {p.index?.synonyms ? <span className="mt-0.5 block max-w-xs truncate text-xs font-normal text-muted">{p.index.synonyms}</span> : null}
                  </th>
                  <td className="px-4 py-3 text-muted">{categoryName(categories, p.categoryId, locale) || '—'}</td>
                  <td className="px-4 py-3">{p.facts.evidenceGrade ? <Badge variant={gradeVariant(p.facts.evidenceGrade)}>{p.facts.evidenceGrade}</Badge> : <span className="text-muted">—</span>}</td>
                  <td className="px-4 py-3 text-muted">{(locale === 'en' ? p.facts.halfLife : halfLifeLabel(p.facts.halfLife)) ?? '—'}</td>
                  <td className="px-4 py-3 text-muted">{(locale === 'en' ? p.facts.primaryRoute : routeLabel(p.facts.primaryRoute)) || '—'}</td>
                  <td className="px-4 py-3 text-right font-mono text-muted">{mass ? siteNumber(locale, mass, 2) : '—'}</td>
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
    base: '/controle-de-danos',
    title: 'Controle de danos',
    singular: 'item',
    description: 'Fármacos, peptídeos, plantas e suplementos usados no controle de colaterais, cada um com a própria ficha.',
  },
};

/** The comparisons the backoffice curated for the category in view, up to six (005/FR-008). */
function SuggestedPairs({
  pairs, base, locale, inline = false,
}: {
  pairs: ComparisonPairView[];
  base: string;
  locale: Locale;
  /** Side by side above the results, and not one under the other beside them. */
  inline?: boolean;
}) {
  if (!pairs.length) return null;
  return (
    <nav aria-label={siteSay(locale, 'Comparações sugeridas')} data-testid="suggested-pairs" className={cn(inline && 'mb-6')}>
      <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted">{siteSay(locale, 'Comparações sugeridas')}</p>
      <ul className={inline ? 'flex flex-wrap gap-2' : 'space-y-1.5'}>
        {pairs.slice(0, 6).map(({ id, first, second }) => (
          <li key={id}>
            <Link
              href={SiteLocale.publicHref(locale, compareHref([first.slug, second.slug], base))}
              className="block rounded-lg border border-border px-3 py-2 text-xs leading-snug text-muted hover:bg-elevated hover:text-foreground"
            >
              {first.name} <span className="text-primary">vs</span> {second.name}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** What the server reads for one list; the selection of the address is made here. */
export type CatalogData = {
  selection?: Record<string, string>;
  type: ProductType;
  /** Harm control mixes types, so it has a domain of its own. */
  domain: HarmCatalog | null;
  products: Product[];
  categories: Category[];
  stacks: StackSummary[];
  /** The curated comparisons of each category, by its address (005/FR-008). */
  pairs: Record<string, ComparisonPairView[]>;
};

export const catalogBase = (type: ProductType): string | undefined => pages[type]?.base;

/** The static collection is selected in the browser (039/FR-005, 005/FR-029). */
export function CatalogList({
  type, domain, products: every, categories, stacks, pairs: curated, selection,
}: CatalogData) {
  const params = useAddress(selection);
  const page = pages[type];
  if (!page) notFound();
  const locale = useSiteLocale();
  const { base, singular: label } = page;
  const publicBase = SiteLocale.publicPath(locale, base);
  const harm = type === 'supply';
  const peptide = type === 'peptide';
  // 005/FR-002, AC-002.4: a catalog with no published item has no page; its address is not-found.
  const total = (domain?.items ?? every).length;
  if (total === 0) notFound();
  const asked = readQuery(params, base);
  // 023/FR-016: with a compound in use, the page holds only what its records name.
  const compound = domain?.compounds.find(({ slug }) => slug === asked.uso);
  const query = { ...asked, uso: compound?.slug ?? '' };
  const scoped = domain && compound ? harmOf(domain, compound) : domain ?? undefined;
  const products = scoped?.items ?? every;
  const selected = categories.find((c) => c.slug === query.categoria);
  // 005/FR-008: the pairs the backoffice curated for the selected category, up to six.
  const paired = peptide ? categoriesOf(query.categoria, categories) : [selected ?? []].flat();
  const pairs = paired.flatMap(({ slug }) => curated[slug] ?? []);
  const summaryOf = (p: Product) => localText(p.texts, 'summary', locale);
  const found = peptide ? peptidesOf({ products, categories, summaryOf }, query)
    : applyQuery(products, query, selected?.id ?? null, summaryOf);
  // An item of harm control is a drug, a peptide, a plant, or a supplement (023/FR-007).
  const classes = domain?.classes ?? [];
  const isOf = (key: KindKey) => (p: Product) => substanceKind(p, classes) === kindNames[key][0];
  const matched = harm && query.tipo ? found.filter(isOf(query.tipo)) : found;
  // A band is defined by the whole list and counted in the result of the other filters.
  const bands = peptide ? [] : bandsOf(products, matched, query.faixa, scoped);
  const band = bands.find(({ key }) => key === query.faixa)?.key ?? '';
  const orderAsked = peptide ? askedOrder(params.ordem) : '';
  const ordered = peptide && !orderAsked ? inPurposeOrder(matched, categories) : matched;
  const list = inBand(products, band, ordered, scoped);
  // The collaterals of the page. A search leaves only the ones that still hold an item.
  const signals = harm ? harmSignals(matched, scoped, locale)
    .filter(({ items }) => items.length || matched.length === products.length) : [];
  const counts = new Map<string, number>();
  products.forEach((p) => {
    if (!p.categoryId) return;
    counts.set(p.categoryId, (counts.get(p.categoryId) ?? 0) + 1);
  });
  const shown = categories.filter((c) => counts.has(c.id));
  const facets = facetsOf(products);
  // Harm control is read by collateral; its categories are chemistry and stay out of the filters.
  const groupName = harm ? siteSay(locale, 'Colateral') : siteSay(locale, 'Categoria');
  const group = harm ? band : selected?.slug ?? '';
  const groups: { key: string; label: string; count: number | null }[] = harm
    ? signals.map((own) => ({ key: own.key, label: own.label, count: own.items.length }))
    : shown.map((category) => ({
      key: category.slug,
      label: locale === 'en' ? category.nameEn : category.namePt,
      count: counts.get(category.id) ?? 0,
    }));
  const publicHref = (href: string) => {
    const [path, search] = href.split('?');
    const prefixed = SiteLocale.publicPath(locale, path ?? base);
    return search ? `${prefixed}?${search}` : prefixed;
  };
  const to = (change: Partial<CatalogQuery>) => (
    peptide
      ? publicHref(peptideHref(query, change, orderAsked))
      : queryHref(publicBase, query, change)
  );
  const filtered = Boolean(query.q || selected || query.via || query.evidencia
    || query.status || query.sequencia || query.objetivo || query.uso || query.tipo || band);
  const collaterals = signals.filter(({ key }) => !band || key === band);
  const groupHref = (key: string) => to(harm ? { faixa: key } : { categoria: key });
  const tiles = catalogTiles(type, products, shown.length, facets.sequencia);
  const main = (
    <main className="mx-auto w-full max-w-7xl px-4 py-10 lg:px-8 lg:pt-6" data-design="public-catalog">
      {peptide ? (
        <PeptideOpening
          products={products}
          list={list}
          categories={categories}
          query={query}
          asked={orderAsked}
        />
      ) : null}
      {type !== 'supply' && type !== 'peptide' && hasWorld(type) ? (
        <CatalogOpening
          type={type}
          title={siteSay(locale, page.title)}
          total={total}
          products={products}
          list={list}
          objective={query.objetivo}
          objectiveHref={(objetivo) => to({ objetivo })}
          bands={bands}
          band={band}
          bandTotal={matched.length}
          bandHref={(faixa) => to({ faixa })}
          locale={locale}
        />
      ) : null}
      {hasWorld(type) ? null : (
        <>
          <PageHeader
            eyebrow={siteSay(locale, 'Catálogo')}
            title={siteSay(locale, page.title)}
            description={siteSay(locale, page.description)}
          />
          <section className="public-hero mt-8 grid items-center gap-5 overflow-hidden p-5 sm:p-7 lg:grid-cols-[1fr_240px]" aria-label={siteSay(locale, 'Orientação do catálogo')}>
            <div className="relative z-10">
              <p className="public-kicker">{siteSay(locale, 'Leitura por contexto')}</p>
              <h2 className="public-display mt-2 text-xl font-semibold sm:text-2xl">{siteSay(locale, 'Escolha uma ficha para começar.')}</h2>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
                {siteSay(locale, 'Pesquise pelo nome, sinônimo, número CAS, classe ou mecanismo, ou filtre por\n                categoria, via e evidência. Cada resultado leva à ficha completa e mantém os\n                dados publicados separados de qualquer registro pessoal.')}
              </p>
              <div className="mt-4 flex flex-wrap gap-2 text-xs text-muted">
                <span className="rounded-full border border-border bg-background/60 px-3 py-1.5">
                  {products.length} {siteSay(locale, 'publicados')}
                </span>
                <span className="rounded-full border border-border bg-background/60 px-3 py-1.5">{list.length} {siteSay(locale, 'neste recorte')}</span>
                {selected ? <span className="rounded-full border border-primary/30 bg-primary/10 px-3 py-1.5 text-primary">{locale === 'en' ? selected.nameEn : selected.namePt}</span> : null}
              </div>
              <dl className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label={siteSay(locale, 'Números do catálogo')}>
                {tiles.map(([name, value]) => (
                  <div key={name} className="rounded-xl border border-border bg-background/60 px-3 py-2">
                    <dt className="text-[11px] uppercase tracking-wider text-muted">{siteSay(locale, name)}</dt>
                    <dd className="public-display mt-0.5 text-xl font-semibold">{typeof value === 'string' ? siteSay(locale, value) : value}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <CatalogHero type={type} className="pointer-events-none hidden w-full opacity-90 lg:block" />
          </section>
        </>
      )}
      {harm ? null : (
        <CatalogMap
          base={publicBase}
          total={total}
          locale={locale}
          entries={shown.map((category) => ({
            slug: category.slug, name: locale === 'en' ? category.nameEn : category.namePt, count: counts.get(category.id) ?? 0,
          }))}
        />
      )}
      <div className={cn('mt-8', !peptide && 'grid gap-8 lg:grid-cols-[260px_minmax(0,1fr)]')}>
        {peptide ? null : (<aside aria-label={siteSay(locale, 'Filtros')} className="public-surface h-fit min-w-0 space-y-6 p-4">
          <SuggestedPairs pairs={pairs} base={publicBase} locale={locale} />
          <form role="search" action={publicBase} className="relative">
            {(['categoria', 'via', 'evidencia', 'status'] as const).map((key) => (
              query[key] ? <input key={key} type="hidden" name={key} value={query[key]} /> : null
            ))}
            {query.sequencia ? <input type="hidden" name="sequencia" value="1" /> : null}
            {band ? <input type="hidden" name="faixa" value={band} /> : null}
            {query.objetivo ? <input type="hidden" name="objetivo" value={query.objetivo} /> : null}
            {query.ordem !== 'nome' ? <input type="hidden" name="ordem" value={query.ordem} /> : null}
            {query.uso ? <input type="hidden" name="uso" value={query.uso} /> : null}
            {query.tipo ? <input type="hidden" name="tipo" value={query.tipo} /> : null}
            {query.vista !== defaultView(base) ? <input type="hidden" name="vista" value={query.vista} /> : null}
            <label htmlFor="busca" className="sr-only">{siteSay(locale, 'Buscar')}</label>
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
            <input key={`${publicBase}:${query.q}`} id="busca" name="q" defaultValue={query.q} placeholder={siteSay(locale, 'Nome, sinônimo, CAS…')} className="h-10 w-full rounded-lg border border-input bg-surface pl-9 pr-3 text-sm placeholder:text-muted" />
          </form>
          <div>
            <p className="mb-2 flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-muted"><SlidersHorizontal className="size-3.5" aria-hidden /> {groupName}</p>
            <ul className="flex flex-wrap gap-1.5 lg:flex-col lg:gap-0.5">
              {[{ key: '', label: siteSay(locale, harm ? 'Todos' : 'Todas'), count: null }, ...groups].map((own) => (
                <li key={own.key} className="max-w-full">
                  <Link href={groupHref(own.key)} aria-current={own.key === group ? 'true' : undefined} className={cn('flex min-h-9 items-center justify-between gap-3 rounded-lg px-3 py-1.5 text-sm', own.key === group ? 'bg-primary/10 text-primary' : 'text-muted hover:bg-elevated')}>
                    <span className="min-w-0 break-words leading-snug">{own.label}</span>
                    {own.count ? <span className="hidden shrink-0 font-mono text-xs text-muted lg:inline">{own.count}</span> : null}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          {harm ? (
            <FacetGroup
              title={siteSay(locale, 'Tipo')}
              entries={(Object.keys(kindNames) as KindKey[]).map((key) => ({
                value: key,
                label: siteSay(locale, kindNames[key][1]),
                count: found.filter(isOf(key)).length,
              })).filter(({ value, count }) => count > 0 || value === query.tipo)}
              active={query.tipo}
              href={(value) => to({ tipo: value as KindKey | '' })}
            />
          ) : null}
          <FacetGroup
            title={siteSay(locale, 'Evidência')}
            entries={facets.evidencia.map((f) => ({ ...f, label: `${siteSay(locale, 'Grau')} ${f.value}` }))}
            active={query.evidencia}
            href={(value) => to({ evidencia: value })}
          />
          <FacetGroup title={siteSay(locale, 'Via principal')} entries={facets.via.map((f) => ({ ...f, label: routeLabel(f.value) }))} active={query.via} href={(value) => to({ via: value })} />
          <FacetGroup title={siteSay(locale, 'Situação regulatória')} entries={facets.status} active={query.status} href={(value) => to({ status: value })} />
          {!compoundCatalog(type) && facets.sequencia ? (
            <div>
              <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted">{siteSay(locale, 'Estrutura')}</p>
              <Link href={to({ sequencia: !query.sequencia })} className={chip(query.sequencia)} aria-current={query.sequencia ? 'true' : undefined}>
                {siteSay(locale, 'Com sequência publicada')}
                <span className="font-mono text-[11px] opacity-70">{facets.sequencia}</span>
              </Link>
            </div>
          ) : null}
          {filtered ? (
            <Link href={queryHref(publicBase, readQuery({}, base), { ordem: query.ordem, vista: query.vista })} className="block text-xs text-primary hover:underline">
              {siteSay(locale, 'Limpar todos os filtros')}
            </Link>
          ) : null}
        </aside>)}
        <section id="resultados" aria-label={siteSay(locale, 'Resultados')} className="min-w-0 scroll-mt-28">
          {peptide ? (
            <SuggestedPairs pairs={pairs} base={publicBase} locale={locale} inline />
          ) : null}
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted">{list.length} {siteSay(locale, list.length === 1 ? 'item' : 'itens')}</p>
            <div className="flex flex-wrap items-center gap-3">
              <nav aria-label={siteSay(locale, 'Ordenar por')} className="flex flex-wrap items-center gap-1.5">
                <ArrowDownAZ className="size-4 text-muted" aria-hidden />
                {peptide ? (
                  <Link
                    href={publicHref(peptideHref({ ...query, ordem: 'nome' }))}
                    className={chip(!orderAsked)}
                    aria-current={!orderAsked ? 'true' : undefined}
                  >
                    {siteSay(locale, 'Objetivo')}
                  </Link>
                ) : null}
                {(Object.keys(sortLabels) as SortKey[]).map((key) => {
                  const current = peptide && key === 'nome' ? orderAsked === 'nome' : query.ordem === key;
                  return (
                    <Link
                      key={key}
                      href={to({ ordem: key })}
                      className={chip(current)}
                      aria-current={current ? 'true' : undefined}
                    >
                      {siteSay(locale, sortLabels[key])}
                    </Link>
                  );
                })}
              </nav>
              <nav aria-label={siteSay(locale, 'Modo de exibição')} className="flex gap-1">
                {harm ? (
                  <Link
                    href={to({ vista: 'colateral' })}
                    className={chip(query.vista === 'colateral')}
                    aria-current={query.vista === 'colateral' ? 'true' : undefined}
                  >
                    <ListTree className="size-3.5" aria-hidden />
                    {siteSay(locale, 'Por colateral')}
                  </Link>
                ) : null}
                {peptide ? (
                  <Link
                    href={to({ vista: 'lista' })}
                    className={chip(query.vista === 'lista')}
                    aria-current={query.vista === 'lista' ? 'true' : undefined}
                  >
                    <List className="size-3.5" aria-hidden />
                    {siteSay(locale, 'Lista')}
                  </Link>
                ) : null}
                {peptide ? null : (
                  <Link
                    href={to({ vista: 'grade' })}
                    className={chip(query.vista === 'grade')}
                    aria-current={query.vista === 'grade' ? 'true' : undefined}
                  >
                    <LayoutGrid className="size-3.5" aria-hidden />
                    {siteSay(locale, 'Grade')}
                  </Link>
                )}
                <Link
                  href={to({ vista: 'tabela' })}
                  className={chip(query.vista === 'tabela')}
                  aria-current={query.vista === 'tabela' ? 'true' : undefined}
                >
                  <Table2 className="size-3.5" aria-hidden />
                  {siteSay(locale, 'Tabela')}
                </Link>
              </nav>
            </div>
          </div>
          {query.vista === 'colateral' && band ? <CollateralGroups signals={collaterals} stacks={stacks} locale={locale} /> : null}
          {query.vista === 'colateral' && !band && collaterals.length ? <CollateralIndex signals={collaterals} hrefOf={groupHref} locale={locale} /> : null}
          {list.length && query.vista === 'tabela' ? <ResultsTable list={list} categories={categories} scope={type} classes={classes} locale={locale} /> : null}
          {list.length && query.vista === 'grade' && !peptide ? (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{list.map((p) => (
              <div key={p.id} className="relative flex">
                <ProductCard
                  p={p}
                  category={categoryName(categories, p.categoryId, locale)}
                  kind={harm ? substanceKind(p, classes) : undefined}
                  domain={scoped}
                  locale={locale}
                />
                {p.type === type ? <CompareToggle scope={type} slug={p.slug} name={p.name} className="absolute right-3 top-[9rem]" /> : null}
              </div>
            ))}</div>
          ) : null}
          {list.length || (query.vista === 'colateral' && collaterals.length) ? null : (
            <EmptyState
              icon={<Search />}
              title={siteSay(locale, 'Nada encontrado')}
              description={`Nenhum ${label} combina com essa busca nesta categoria.`}
              action={<Link href={publicBase} className={buttonVariants({ variant: 'outline' })}>{siteSay(locale, 'Limpar filtros')}</Link>}
            />
          )}
        </section>
      </div>
      <CompareTray scope={type} base={publicBase} />
    </main>
  );
  if (!harm || !domain) return main;
  return (
    <>
      <HarmOpening
        title={siteSay(locale, page.title)}
        signals={signals}
        band={band}
        bandHref={(faixa) => to({ faixa })}
        use={{
          compounds: domain.compounds.map((own) => ({
            ...own, href: publicProductHref(locale, own),
          })),
          chosen: query.uso,
          hrefs: Object.fromEntries(['', ...domain.compounds.map(({ slug }) => slug)]
            .map((uso) => [uso, to({ uso, faixa: '' })])),
        }}
        stacks={stacks}
        items={found}
        classes={classes}
        kind={query.tipo}
        kindHref={(tipo) => to({ tipo })}
        locale={locale}
      />
      {main}
    </>
  );
}
