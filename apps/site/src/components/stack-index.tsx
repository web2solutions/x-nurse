import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  ArrowUpRight, LayoutGrid, Search, SlidersHorizontal, Table2,
} from 'lucide-react';
import type { StackSummary } from '@x-nurse/contracts';
import {
  Badge, EmptyState, buttonVariants, cn,
} from '@x-nurse/ui';
import { PropArt } from '@x-nurse/ui/scenes';
import { catalog } from '../lib/catalog';
import { initialOf } from '../lib/catalog-query';
import {
  narrowStacks, readStackQuery, riskRank, stackHref, stackSpanLabel, uncategorized, unrated,
  type StackParams, type StackQuery,
} from '../lib/stack-list';
import { categoryLabel, riskLabel } from '../lib/stack-timeline';
import { domainGuides } from '../lib/domain-guides';
import { stackTower, weeksOf } from '../lib/stack-scenes';
import { stackFacts } from '../lib/item-facts';
import { countBands, keepBand, stackBands } from '../lib/list-bands';
import { BandFilter } from './guides/band-filter';
import { FigureList, type FigureEntry } from './guides/figure-list';
import { OpeningFrame } from './guides/guide-frame';
import { CatalogMap } from './UI/catalog-map';

const chip = (active: boolean) => cn(
  'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition-colors',
  active ? 'border-primary/40 bg-primary/10 text-primary' : 'border-border text-muted hover:bg-elevated',
);

const letterId = (letter: string) => `letra-${letter === '#' ? 'num' : letter}`;

const noProtocol = 'Esta ficha não traz uma tabela de protocolo.';

const aside = 'public-surface h-fit min-w-0 space-y-6 p-4 lg:sticky lg:top-24 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto';

const riskTone = (risk: string | null): 'secondary' | 'warning' | 'danger' | 'outline' => {
  if (risk === 'High') return 'danger';
  if (risk === 'Moderate') return 'warning';
  if (risk === 'Low') return 'secondary';
  return 'outline';
};

const riskName = (risk: string): string => (
  risk === unrated ? 'Sem risco' : (riskLabel(risk) ?? risk)
);

function categoryLine(stack: StackSummary): string {
  if (stack.categories.length === 0) return 'Sem categoria';
  return stack.categories.map(categoryLabel).join(' · ');
}

function StackCard({ stack, tallest }: { stack: StackSummary; tallest: number }) {
  const tower = stackTower(stack, tallest, domainGuides.stack.color);
  const span = stack.compounds === 0 ? null : stackSpanLabel(stack);
  const risk = riskLabel(stack.risk);
  return (
    <Link href={`/stacks/${stack.slug}`} className="public-surface-hover group flex h-full flex-col rounded-2xl border border-border bg-card p-5 transition-colors hover:bg-elevated/40">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs text-muted">{categoryLine(stack)}</p>
          <h3 className="public-display mt-1 text-lg font-semibold tracking-tight group-hover:text-primary">{stack.name}</h3>
        </div>
        <ArrowUpRight className="size-4 shrink-0 text-muted group-hover:text-primary" aria-hidden />
      </div>
      {tower ? (
        <div className="mt-4 flex items-end gap-4 rounded-xl bg-[color-mix(in_srgb,#818cf8_10%,transparent)] px-4 pt-3">
          <PropArt prop={tower} className="h-32 shrink-0" />
          <p className="pb-4"><span className="public-display block text-4xl leading-none">{stack.compounds}</span><span className="text-sm text-muted">{stack.compounds === 1 ? 'composto' : 'compostos'}</span></p>
        </div>
      ) : null}
      {stack.summary ? <p className="mt-3 line-clamp-2 text-sm text-muted">{stack.summary}</p> : null}
      {span || risk ? (
        <dl className="mt-4 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-border pt-4">
          {span ? (
            <div className="min-w-0">
              <dt className="text-[11px] uppercase tracking-wide text-muted">Duração</dt>
              <dd className="mt-0.5 truncate text-sm">{span}</dd>
            </div>
          ) : null}
          {risk ? (
            <div className="min-w-0">
              <dt className="text-[11px] uppercase tracking-wide text-muted">Risco</dt>
              <dd className="mt-0.5"><Badge variant={riskTone(stack.risk)}>{risk}</Badge></dd>
            </div>
          ) : null}
        </dl>
      ) : null}
      {stack.compounds === 0 ? <p className="mt-4 border-t border-border pt-4 text-sm text-muted">{noProtocol}</p> : null}
    </Link>
  );
}

function StackTable({ list }: { list: StackSummary[] }) {
  const firstOf = new Map<string, string>();
  list.forEach((stack) => {
    const letter = initialOf(stack.name);
    if (!firstOf.has(letter)) firstOf.set(letter, stack.slug);
  });
  return (
    <div>
      {firstOf.size > 1 ? (
        <nav aria-label="Índice de A a Z" className="mb-3 flex flex-wrap gap-1">
          {[...firstOf.keys()].map((letter) => (
            <a key={letter} href={`#${letterId(letter)}`} className="grid size-8 place-items-center rounded-md border border-border font-mono text-xs text-muted hover:bg-elevated hover:text-foreground">{letter}</a>
          ))}
        </nav>
      ) : null}
      <div className="overflow-x-auto rounded-2xl border border-border">
        <table className="w-full min-w-[720px] text-left text-sm">
          <caption className="sr-only">Stacks publicados neste recorte</caption>
          <thead className="bg-surface text-xs uppercase tracking-wider text-muted">
            <tr>
              <th scope="col" className="px-4 py-3 font-medium">Nome</th>
              <th scope="col" className="px-4 py-3 font-medium">Categorias</th>
              <th scope="col" className="px-4 py-3 font-medium">Risco</th>
              <th scope="col" className="px-4 py-3 font-medium">Duração</th>
            </tr>
          </thead>
          <tbody>
            {list.map((stack) => {
              const letter = initialOf(stack.name);
              const anchor = firstOf.get(letter) === stack.slug ? letterId(letter) : undefined;
              return (
                <tr key={stack.slug} id={anchor} className="scroll-mt-32 border-t border-border hover:bg-elevated/40">
                  <th scope="row" className="px-4 py-3 font-medium">
                    <Link href={`/stacks/${stack.slug}`} className="hover:text-primary">{stack.name}</Link>
                    {stack.compounds === 0 ? <span className="mt-1 block text-xs font-normal text-muted">{noProtocol}</span> : null}
                  </th>
                  <td className="px-4 py-3 text-muted">{categoryLine(stack)}</td>
                  <td className="px-4 py-3 text-muted">{riskLabel(stack.risk) ?? '—'}</td>
                  <td className="px-4 py-3 text-muted">{stackSpanLabel(stack) ?? '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** The public stack index. Each card opens the published timeline. */
export async function StackIndex({ params }: { params: StackParams }) {
  const bank = await catalog.publicStacks();
  if (bank.length === 0) notFound();
  const query = readStackQuery(params, bank);
  const matched = narrowStacks(bank, query);
  const bands = countBands(stackBands, matched, query.faixa);
  const band = bands.find(({ key }) => key === query.faixa)?.key ?? '';
  const list = keepBand(stackBands, band, matched);
  const categoryCounts = new Map<string, number>();
  bank.forEach((stack) => {
    const names = stack.categories.length === 0 ? [uncategorized] : stack.categories;
    names.forEach((name) => categoryCounts.set(name, (categoryCounts.get(name) ?? 0) + 1));
  });
  const categories = [...categoryCounts.entries()].sort((left, right) => (
    categoryLabel(left[0]).localeCompare(categoryLabel(right[0]), 'pt')
  ));
  const riskCounts = new Map<string, number>();
  bank.forEach((stack) => {
    const key = stack.risk ?? unrated;
    riskCounts.set(key, (riskCounts.get(key) ?? 0) + 1);
  });
  const risks = [...riskCounts.entries()].sort((left, right) => (
    riskRank(left[0]) - riskRank(right[0]) || riskName(left[0]).localeCompare(riskName(right[0]), 'pt')
  ));
  const to = (change: Partial<StackQuery>) => stackHref(query, change);
  const filtered = Boolean(query.q || query.categoria || query.risco || band);
  const tallest = Math.max(...bank.map((stack) => weeksOf(stack) ?? 0));
  // The wall goes from the shortest tower to the tallest one.
  const towers = [...list].sort((a, b) => (weeksOf(a) ?? 0) - (weeksOf(b) ?? 0))
    .flatMap((stack): FigureEntry[] => {
      const prop = stackTower(stack, tallest, domainGuides.stack.color);
      return prop ? [{
        href: `/stacks/${stack.slug}`,
        name: stack.name,
        note: stackSpanLabel(stack) ?? '',
        facts: stackFacts(stack),
        prop,
      }] : [];
    });
  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-10 lg:px-8" data-design="public-stacks">
      <OpeningFrame
        kind="stack"
        title="stacks"
        total={bank.length}
        tools={bands.length ? (
          <BandFilter
            label="Duração"
            bands={bands}
            band={band}
            total={matched.length}
            to={(faixa) => to({ faixa })}
          />
        ) : null}
      >
        {towers.length ? (
          <FigureList
            layout="wall"
            label={`${towers.length} torres em 3D, uma por stack`}
            hint="Toque em uma torre"
            about="Veja objetivo, compostos e duração"
            entries={towers}
          />
        ) : null}
      </OpeningFrame>
      <CatalogMap
        base="/stacks"
        total={bank.length}
        entries={categories.map(([slug, count]) => ({
          slug,
          name: slug === uncategorized ? 'Sem categoria' : categoryLabel(slug),
          count,
        }))}
      />
      <div className="mt-8 grid gap-8 lg:grid-cols-[260px_minmax(0,1fr)]">
        <aside aria-label="Filtros" className={aside}>
          <form role="search" action="/stacks" className="relative">
            {query.categoria ? <input type="hidden" name="categoria" value={query.categoria} /> : null}
            {query.risco ? <input type="hidden" name="risco" value={query.risco} /> : null}
            {band ? <input type="hidden" name="faixa" value={band} /> : null}
            {query.vista !== 'grade' ? <input type="hidden" name="vista" value={query.vista} /> : null}
            <label htmlFor="stack-q" className="sr-only">Buscar</label>
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
            <input id="stack-q" name="q" defaultValue={query.q} placeholder="Nome, resumo ou categoria" className="h-10 w-full rounded-lg border border-input bg-surface pl-9 pr-3 text-sm placeholder:text-muted" />
          </form>
          <div>
            <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted">Risco</p>
            <ul className="flex flex-wrap gap-1.5">
              {risks.map(([key, count]) => (
                <li key={key}>
                  <Link href={to({ risco: query.risco === key ? '' : key })} className={chip(query.risco === key)} aria-current={query.risco === key ? 'true' : undefined}>
                    {riskName(key)}
                    <span className="font-mono text-[11px] opacity-70">{count}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <p className="mb-2 flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-muted"><SlidersHorizontal className="size-3.5" aria-hidden /> Categoria</p>
            <ul className="flex flex-wrap gap-1.5 lg:flex-col lg:gap-0.5">
              <li><Link href={to({ categoria: '' })} className={cn('block rounded-lg px-3 py-1.5 text-sm', !query.categoria ? 'bg-primary/10 text-primary' : 'text-muted hover:bg-elevated')}>Todas</Link></li>
              {categories.map(([slug, count]) => (
                <li key={slug}>
                  <Link href={to({ categoria: slug })} className={cn('flex justify-between gap-3 rounded-lg px-3 py-1.5 text-sm', query.categoria === slug ? 'bg-primary/10 text-primary' : 'text-muted hover:bg-elevated')}>
                    <span className="min-w-0 break-words">{slug === uncategorized ? 'Sem categoria' : categoryLabel(slug)}</span>
                    <span className="hidden shrink-0 font-mono text-xs text-muted lg:inline">{count}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          {filtered ? <Link href={to({
            q: '', categoria: '', risco: '', faixa: '',
          })} className="block text-xs text-primary hover:underline">Limpar todos os filtros</Link> : null}
        </aside>
        <section aria-label="Resultados" className="min-w-0">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted">{list.length} {list.length === 1 ? 'item' : 'itens'}</p>
            <nav aria-label="Modo de exibição" className="flex gap-1">
              <Link href={to({ vista: 'grade' })} className={chip(query.vista === 'grade')} aria-current={query.vista === 'grade' ? 'true' : undefined}><LayoutGrid className="size-3.5" aria-hidden />Grade</Link>
              <Link href={to({ vista: 'tabela' })} className={chip(query.vista === 'tabela')} aria-current={query.vista === 'tabela' ? 'true' : undefined}><Table2 className="size-3.5" aria-hidden />Tabela</Link>
            </nav>
          </div>
          {list.length === 0 ? (
            <EmptyState
              icon={<Search />}
              title="Nada encontrado"
              description="Nenhuma stack combina com essa busca neste recorte."
              action={<Link href={to({
                q: '', categoria: '', risco: '', faixa: '',
              })} className={buttonVariants({ variant: 'outline' })}>Limpar filtros</Link>}
            />
          ) : null}
          {list.length > 0 && query.vista === 'tabela' ? <StackTable list={list} /> : null}
          {list.length > 0 && query.vista === 'grade' ? (
            <div className="grid items-stretch gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {list.map((stack) => <StackCard key={stack.slug} stack={stack} tallest={tallest} />)}
            </div>
          ) : null}
        </section>
      </div>
    </main>
  );
}
