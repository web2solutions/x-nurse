import type { CSSProperties } from 'react';
import { ArrowRight, ChevronDown } from 'lucide-react';
import { Badge } from '@x-nurse/ui';
import type { StackSummary } from '@x-nurse/contracts';
import Link from '../page-link';
import type {
  Cause, Effect, Link as Path, Signal, SignalItem,
} from '../../lib/compound-scenes';
import { accentOf, domainGuides } from '../../lib/domain-guides';
import { stacksWith } from '../../lib/harm-map';
import { EvidenceList } from './evidence-list';
import { Care } from './signal-stage';

/** The sources a block opens with; the others wait behind one tap. */
const SHOWN = 2;

const more = 'flex min-h-11 w-fit cursor-pointer list-none items-center gap-2 text-sm font-semibold text-[var(--domain)] hover:underline [&::-webkit-details-marker]:hidden';

const Chips = ({ causes, collateral }: { causes: readonly Cause[]; collateral: string }) => (
  <ul className="flex flex-wrap gap-2">
    {causes.map(({ slug, name }) => (
      <li key={slug}><Link href={`/controle-de-danos?faixa=${collateral}&uso=${slug}`} className="inline-flex min-h-9 items-center rounded-full border border-border px-3 text-sm hover:border-[var(--domain)]">{name}</Link></li>
    ))}
  </ul>
);

/** The compounds tied to a collateral: the ones named by themselves, and the rest of the class. */
function Causes({ causes, collateral }: { causes: readonly Cause[]; collateral: string }) {
  const own = causes.filter((cause) => cause.own);
  const byClass = causes.filter((cause) => !cause.own);
  return (
    <div>
      <h3 className="mb-2 text-sm font-semibold">Quem pode causar</h3>
      {own.length ? <Chips causes={own} collateral={collateral} /> : null}
      {byClass.length ? (
        <details className="group mt-1">
          <summary className={more}>
            {`${own.length ? 'Mais ' : ''}${byClass.length} pela classe`}
            <ChevronDown className="size-4 group-open:rotate-180" aria-hidden />
          </summary>
          <Chips causes={byClass} collateral={collateral} />
        </details>
      ) : null}
    </div>
  );
}

const Item = ({ item }: { item: SignalItem }) => (
  <Link href={item.href} className="group flex w-full flex-col rounded-2xl border border-border bg-card p-4 transition-colors hover:border-[var(--domain)] motion-reduce:transition-none">
    <span className="flex items-start justify-between gap-3">
      <span className="font-semibold leading-snug">{item.name}</span>
      <Badge variant="secondary" className="shrink-0">{item.kind}</Badge>
    </span>
    {item.via ? <span className="mt-1 text-sm font-semibold text-[var(--domain)]">{`Age na causa: ${item.via}`}</span> : null}
    {item.note ? <span className="mt-1 text-xs leading-snug text-muted">{item.note}</span> : null}
    {item.lines.map((line) => <span key={line} className="mt-2 text-sm leading-snug">{line}</span>)}
    {item.mitigations.map((text) => <span key={text} className="mt-2 text-sm leading-snug">{text}</span>)}
    <span className="mt-auto flex items-center justify-between gap-3 pt-3 text-xs text-muted">
      <span>{item.halfLife ? `Meia-vida ${item.halfLife}` : ''}</span>
      <ArrowRight className="size-4 shrink-0 text-[var(--domain)]" aria-hidden />
    </span>
  </Link>
);

/** What leads to a collateral, or what it leads to, each with the source of the path. */
const Paths = ({ title, paths }: { title: string; paths: readonly Path[] }) => (paths.length ? (
  <div>
    <h3 className="mb-2 text-sm font-semibold">{title}</h3>
    <ul className="space-y-2">
      {paths.map(({
        key, label, statement, sourceTitle, sourceUrl,
      }) => (
        <li key={key} className="text-sm leading-snug">
          <Link href={`/controle-de-danos?faixa=${key}`} className="inline-flex min-h-8 items-center font-semibold text-[var(--domain)] hover:underline">{label}</Link>
          <span className="block">{statement}</span>
          <a href={sourceUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-6 items-center text-xs text-muted underline decoration-[var(--domain)] underline-offset-4 hover:text-foreground">
            Fonte<span className="sr-only">{`: ${sourceTitle} (abre em outra aba)`}</span>
          </a>
        </li>
      ))}
    </ul>
  </div>
) : null);

const inWhom = { men: 'Em homens', women: 'Em mulheres', both: 'Em homens e mulheres' } as const;

/** Every place where a collateral acts, in whom, and how, with its source (023/FR-022). */
const Effects = ({ effects }: { effects: readonly Effect[] }) => (effects.length ? (
  <div className="lg:col-span-2" data-testid="effects">
    <h3 className="mb-2 text-sm font-semibold">Onde afeta o corpo</h3>
    <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
      {(['men', 'women', 'both'] as const).filter((sex) => effects.some((own) => own.sex === sex))
        .map((sex) => (
          <div key={sex}>
            <h4 className="text-xs text-muted">{inWhom[sex]}</h4>
            <ul className="mt-1 space-y-3">
              {effects.filter((own) => own.sex === sex).map(({
                place, what, how, sourceTitle, sourceUrl,
              }) => (
                <li key={place.slug} className="text-sm leading-snug">
                  <span className="block font-semibold">{what}</span>
                  <span className="block text-xs text-muted">{place.name}</span>
                  <span className="block">{how}</span>
                  <a href={sourceUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-6 items-center text-xs text-muted underline decoration-[var(--domain)] underline-offset-4 hover:text-foreground">
                    Fonte<span className="sr-only">{`: ${sourceTitle} (abre em outra aba)`}</span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))}
    </div>
  </div>
) : null);

/**
 * The domain read by collateral: what can cause it, what is used for it, and what public sources
 * say (023/FR-008, FR-017). An item stands in every block a record ties it to.
 */
export function CollateralGroups({ signals, stacks = [] }: {
  signals: Signal[]; stacks?: readonly StackSummary[];
}) {
  return (
    <div
      className="space-y-12"
      style={{ '--domain': accentOf(domainGuides.supply.color) } as CSSProperties}
      data-testid="collateral-groups"
    >
      {signals.map(({
        key, label, says, items, causes, effects, sources, limits, care, drivers, leads,
      }) => {
        const inside = stacksWith(items, stacks);
        const names = new Map([...items, ...causes].map(({ slug, name }) => [slug, name]));
        const nameOf = (slug: string) => names.get(slug);
        return (
          <section key={key} id={`colateral-${key}`} aria-labelledby={`titulo-${key}`} className="scroll-mt-28" data-collateral={key}>
            <h2 id={`titulo-${key}`} className="public-display text-2xl sm:text-3xl">{label}</h2>
            {says ? <p className="mt-1 text-sm text-muted">{says}</p> : null}
            {[effects, causes, sources, limits, drivers, leads].some(({ length }) => length) ? (
              <div className="mt-4 grid gap-6 rounded-2xl border border-border bg-background/60 p-4 lg:grid-cols-2">
                <Effects effects={effects} />
                {causes.length ? <Causes causes={causes} collateral={key} /> : null}
                <Paths title="Vem de" paths={drivers} />
                <Paths title="Leva a" paths={leads} />
                {sources.length ? (
                  <div>
                    <h3 className="mb-2 text-sm font-semibold">O que as fontes dizem</h3>
                    <EvidenceList sources={sources.slice(0, SHOWN)} nameOf={nameOf} />
                    {sources.length > SHOWN ? (
                      <details className="group mt-1">
                        <summary className={more}>
                          {`Mais ${sources.length - SHOWN} ${sources.length - SHOWN === 1 ? 'fonte' : 'fontes'}`}
                          <ChevronDown className="size-4 group-open:rotate-180" aria-hidden />
                        </summary>
                        <EvidenceList sources={sources.slice(SHOWN)} nameOf={nameOf} />
                      </details>
                    ) : null}
                  </div>
                ) : null}
                {limits.length ? (
                  <div data-testid="limits">
                    <h3 className="mb-2 text-sm font-semibold">Cuidado</h3>
                    <EvidenceList sources={limits} nameOf={nameOf} />
                  </div>
                ) : null}
              </div>
            ) : null}
            {care ? <div className="mt-4"><Care care={care} /></div> : null}
            {items.length ? (
              <h3 className="mt-4 text-sm font-semibold">O que se usa <span className="font-mono text-xs text-muted">{items.length}</span></h3>
            ) : null}
            <ul className="mt-2 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {items.map((item) => <li key={item.slug} className="flex"><Item item={item} /></li>)}
            </ul>
            {inside.length ? (
              <details id={`stacks-${key}`} className="group mt-3 scroll-mt-28" open={signals.length === 1}>
                <summary className={more}>
                  {`${inside.length} ${inside.length === 1 ? 'stack' : 'stacks'} com estes itens`}
                  <ChevronDown className="size-4 group-open:rotate-180" aria-hidden />
                </summary>
                <ul className="flex flex-wrap gap-2">
                  {inside.map(({ slug, name }) => (
                    <li key={slug}><Link href={`/stacks/${slug}`} className="inline-flex min-h-9 items-center rounded-full border border-border px-3 text-sm hover:border-[var(--domain)]">{name}</Link></li>
                  ))}
                </ul>
              </details>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}

/** The most items a row of the index names. */
const NAMED = 6;

/**
 * Every collateral in one line each: what it is, who causes it, and what is used, by name. The
 * whole of one opens in its own address (023/FR-008).
 */
export function CollateralIndex({ signals, hrefOf = (key) => `/controle-de-danos?faixa=${key}` }: {
  signals: Signal[]; hrefOf?: (key: string) => string;
}) {
  return (
    <ul
      className="divide-y divide-border border-y border-border"
      style={{ '--domain': accentOf(domainGuides.supply.color) } as CSSProperties}
      data-testid="collateral-groups"
    >
      {signals.map(({
        key, label, says, items, causes, care,
      }) => {
        const rest = items.length - NAMED;
        return (
          <li key={key}>
            <section aria-labelledby={`titulo-${key}`} data-collateral={key} className="grid gap-x-8 gap-y-2 py-5 lg:grid-cols-[17rem_minmax(0,1fr)]">
              <div>
                <h2 id={`titulo-${key}`} className="public-display text-xl">
                  <Link href={hrefOf(key)} className="group inline-flex min-h-9 items-center gap-2 hover:text-[var(--domain)]">
                    {label}<ArrowRight className="size-4 shrink-0 text-[var(--domain)] group-hover:translate-x-1 motion-reduce:transform-none" aria-hidden />
                  </Link>
                </h2>
                {says ? <p className="text-sm leading-snug text-muted">{says}</p> : null}
              </div>
              <div className="min-w-0">
                {items.length ? (
                  <ul className="flex flex-wrap gap-x-5 gap-y-1">
                    {items.slice(0, NAMED).map((item) => (
                      <li key={item.slug}>
                        <Link href={item.href} className="group inline-flex min-h-9 items-baseline gap-1.5">
                          <span className="font-semibold group-hover:text-[var(--domain)]">{item.name}</span>
                          <span className="text-xs text-muted">{item.via ? `${item.kind}, via ${item.via}` : item.kind}</span>
                        </Link>
                      </li>
                    ))}
                    {rest > 0 ? <li><Link href={hrefOf(key)} className="inline-flex min-h-9 items-baseline text-sm text-[var(--domain)] hover:underline">{`mais ${rest}`}</Link></li> : null}
                  </ul>
                ) : null}
                {care && !items.length ? <p className="text-sm leading-snug">{care.text}</p> : null}
                {causes.length ? (
                  <p className="mt-1 text-sm text-muted">
                    {`Causado por ${causes.slice(0, 3).map(({ name }) => name).join(', ')}${causes.length > 3 ? ` e mais ${causes.length - 3}` : ''}`}
                  </p>
                ) : null}
              </div>
            </section>
          </li>
        );
      })}
    </ul>
  );
}
