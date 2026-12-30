import { ArrowRight } from 'lucide-react';
import { cn } from '@x-nurse/ui';
import { residueInfo, residueLegend, sequenceTokens } from '@x-nurse/ui/guide';
import type { Locale } from '@x-nurse/i18n';
import Link from './page-link';
import { type Product, publicProductHref } from '../lib/catalog';
import { siteNumber, siteSay } from '../lib/site-say';
import SiteLocale from '../lib/site-locale';
import { routeLabel } from '../lib/catalog-query';
import type { HomeDomain, HomeStack } from '../lib/home-domains';
import type HomeShowcase from '../lib/home-showcase';
import { CompoundArt, type CompoundKind } from './compound-art';

type CompoundDomain = HomeDomain & { kind: CompoundKind };

const tones: Record<CompoundKind, string> = {
  peptide: 'text-accent',
  steroid: 'text-performance',
  SARM: 'text-info',
  supplement: 'text-success',
  supply: 'text-warning',
  stack: 'text-primary',
};

const order: CompoundKind[] = ['peptide', 'steroid', 'SARM', 'supplement', 'supply', 'stack'];

const compoundsOf = (domains: HomeDomain[]): CompoundDomain[] => order.flatMap((kind) => (
  domains.filter((domain): domain is CompoundDomain => domain.kind === kind)
));

const number = (value: number, locale: Locale) => siteNumber(locale, value);

function Shelf({
  domain, entries, locale,
}: {
  domain: CompoundDomain; entries: { href: string; name: string }[]; locale: Locale;
}) {
  const tone = tones[domain.kind];
  return (
    <li data-live-section={domain.kind} className="grid min-w-0 grid-cols-[4rem_minmax(0,1fr)] items-center gap-4 border-t border-border py-1.5 first:border-t-0">
      <CompoundArt kind={domain.kind} weight={7} className={cn('h-12 w-16', tone)} />
      <div className="min-w-0">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
          <h3 className="font-semibold">{siteSay(locale, domain.label)}</h3>
          <Link href={domain.href} data-domain={domain.kind} className={cn('inline-flex items-center gap-1.5 text-sm font-semibold hover:underline', tone)}>
            <span data-live-count={domain.kind}>{`${number(domain.count, locale)} ${siteSay(locale, domain.unit)}`}</span>
            <ArrowRight className="size-4" aria-hidden />
          </Link>
        </div>
        {entries.length ? (
          <ul className="flex flex-wrap gap-x-4" aria-label={`${siteSay(locale, 'Fichas de')} ${siteSay(locale, domain.label)}`}>
            {entries.map(({ href, name }) => (
              <li key={href} className="min-w-0 max-w-full">
                <Link href={href} className="inline-block !min-h-6 max-w-full truncate py-0.5 text-sm underline decoration-border underline-offset-4 hover:decoration-current">{name}</Link>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </li>
  );
}

/** Every compound catalog with its art, its count, and published entries (AC-027.1). */
export function CompoundShowcase({
  domains, showcase, stacks, locale,
}: {
  domains: HomeDomain[]; showcase: HomeShowcase; stacks: HomeStack[]; locale: Locale;
}) {
  return (
    <ul className="min-w-0">
      {compoundsOf(domains).map((domain) => (
        <Shelf
          key={domain.kind}
          domain={domain}
          locale={locale}
          entries={domain.kind === 'stack'
            ? stacks.slice(0, 2).map(({ slug, name }) => ({
              href: SiteLocale.publicPath(locale, `/stacks/${slug}`), name,
            }))
            : showcase.top(3, domain.kind).map((product) => ({
              href: publicProductHref(locale, product), name: product.name,
            }))}
        />
      ))}
    </ul>
  );
}

/** One real published sheet, opened up: what a visitor finds inside every one of them. */
export function SheetAnatomy({
  product, locale,
}: { product: Product | undefined; locale: Locale }) {
  if (!product) return null;
  const sequence = (product.index?.sequence ?? '').replace(/^H-|-(NH2|OH)$/gu, '');
  const beads = sequenceTokens(sequence).map(residueInfo);
  const legend = Object.entries(residueLegend)
    .filter(([key]) => beads.some(({ kind }) => kind === key));
  const facts = [
    [siteSay(locale, 'Classe'), product.index?.peptideClass],
    [siteSay(locale, 'Massa molar'), product.index?.molarMass ? `${siteNumber(locale, product.index.molarMass, 1)} g/mol` : null],
    [siteSay(locale, 'Via'), siteSay(locale, routeLabel(product.facts.primaryRoute))],
    [siteSay(locale, 'Registro CAS'), product.index?.casNumber],
    [siteSay(locale, 'Evidência'), product.facts.evidenceGrade],
    [siteSay(locale, 'Estrutura'), product.index?.hasStructure ? siteSay(locale, '3D interativa') : null],
  ].filter((fact): fact is [string, string] => Boolean(fact[1]));
  return (
    <article className="public-surface min-w-0 p-5 sm:p-6" data-home-sheet={product.slug}>
      <h3 className="public-display text-xl tracking-tight sm:text-2xl">{product.name}</h3>
      <dl className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(min(100%,9rem),1fr))] gap-x-4 gap-y-3">
        {facts.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-xs text-muted">{label}</dt>
            <dd className="mt-1 break-words font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-5 text-xs text-muted">{`${siteSay(locale, 'Sequência')}: ${beads.length} ${siteSay(locale, 'aminoácidos')}`}</p>
      <div className="mt-3 flex flex-wrap gap-1.5" role="img" aria-label={`${siteSay(locale, 'Sequência')}: ${beads.map(({ code }) => code).join('-')}`}>
        {beads.map(({ code, name, kind }, index) => (
          <span
            key={`${index}-${code}`}
            title={name}
            className="public-bead grid h-8 min-w-10 place-items-center rounded-full border px-1.5 font-mono text-xs"
            style={{
              animationDelay: `${index * 30}ms`, color: residueLegend[kind].color, borderColor: `${residueLegend[kind].color}66`, background: `${residueLegend[kind].color}22`,
            }}
          >
            {code}
          </span>
        ))}
      </div>
      <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted" aria-label={siteSay(locale, 'Legenda das classes')}>
        {legend.map(([kind, item]) => (
          <li key={kind} className="flex items-center gap-1.5">
            <span className="size-3 rounded-full" style={{ background: item.color }} aria-hidden />
            {siteSay(locale, item.label)}
          </li>
        ))}
      </ul>
      <Link href={publicProductHref(locale, product)} className="mt-5 inline-flex items-center gap-2 rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground hover:bg-primary-strong">
        {`${siteSay(locale, 'Abrir')} ${product.name}`}
        <ArrowRight className="size-4" aria-hidden />
      </Link>
    </article>
  );
}
