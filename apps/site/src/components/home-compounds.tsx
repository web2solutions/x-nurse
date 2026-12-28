import { ArrowRight } from 'lucide-react';
import { cn } from '@x-nurse/ui';
import { residueInfo, residueLegend, sequenceTokens } from '@x-nurse/ui/guide';
import type { Locale } from '@x-nurse/i18n';
import Link from './page-link';
import { type Product, publicProductHref } from '../lib/catalog';
import { requestLocale } from '../lib/site-request-locale';
import { siteNumber, siteSay } from '../lib/site-say';
import SiteLocale from '../lib/site-locale';
import { routeLabel } from '../lib/catalog-query';
import type { HomeDomain, HomeStack } from '../lib/home-domains';
import type HomeShowcase from '../lib/home-showcase';
import { CompoundArt, hexagon, type CompoundKind } from './compound-art';

type CompoundDomain = HomeDomain & { kind: CompoundKind };

type Pitch = { text: string; tone: string; wash: string };

/** What each catalog offers; it describes the sheets, never an effect (AC-027.3). */
const pitches: Record<CompoundKind, Pitch> = {
  peptide: {
    text: 'Sequência, classe, massa e mecanismo. Gire a estrutura 3D e veja cada aminoácido.',
    tone: 'text-accent',
    wash: 'from-accent/16',
  },
  steroid: {
    text: 'Os clássicos e os raros, com família, via e meia-vida de cada molécula.',
    tone: 'text-performance',
    wash: 'from-performance/16',
  },
  SARM: {
    text: 'Os moduladores seletivos em um só lugar, com classe, via e meia-vida.',
    tone: 'text-info',
    wash: 'from-info/16',
  },
  supplement: {
    text: 'De aminoácidos a adaptógenos: descubra a classe e o perfil de cada um.',
    tone: 'text-success',
    wash: 'from-success/14',
  },
  supply: {
    text: 'Os itens de apoio do catálogo, com classe, via e meia-vida.',
    tone: 'text-warning',
    wash: 'from-warning/12',
  },
  stack: {
    text: 'Combinações montadas, com cada composto no seu lugar da linha do tempo.',
    tone: 'text-primary',
    wash: 'from-primary/18',
  },
};

const order: CompoundKind[] = ['peptide', 'steroid', 'SARM', 'supplement', 'supply', 'stack'];

const compoundsOf = (domains: HomeDomain[]): CompoundDomain[] => order.flatMap((kind) => (
  domains.filter((domain): domain is CompoundDomain => domain.kind === kind)
));

const number = (value: number, locale: Locale) => siteNumber(locale, value);

/** Six cells around the center, clockwise from the top left. */
const cells = [[162, 95], [318, 95], [396, 230], [318, 365], [162, 365], [84, 230]] as const;

/** A name too wide for its cell breaks once, at the space that leaves the two lines most even. */
function labelLines(label: string): string[] {
  if (label.length <= 14) return [label];
  const words = label.split(' ');
  const cuts = words.slice(1).map((_, at) => [
    words.slice(0, at + 1).join(' '), words.slice(at + 1).join(' '),
  ]);
  return cuts.sort((a, b) => (
    Math.max(...a.map((line) => line.length)) - Math.max(...b.map((line) => line.length))
  ))[0] ?? [label];
}

/** The compound catalogs as a honeycomb, each cell a link with its real count (AC-027.2). */
export async function CatalogMap({ domains }: { domains: HomeDomain[] }) {
  const locale = await requestLocale();

  const compounds = compoundsOf(domains);
  if (!compounds.length) return null;
  const sheets = compounds.reduce((sum, { kind, count }) => sum + (kind === 'stack' ? 0 : count), 0);
  return (
    <nav aria-label={siteSay(locale, 'Mapa dos catálogos')} className="mx-auto w-full max-w-xl">
      <svg viewBox="4 4 472 452" className="h-auto w-full overflow-visible" role="presentation">
        <g aria-hidden>
          <path d={hexagon(240, 230, 84)} className="fill-primary/25 stroke-primary" strokeWidth="2.5" />
          <path d={hexagon(240, 230, 74)} className="fill-background/70" />
          <text x="240" y="236" textAnchor="middle" className="public-display fill-foreground" fontSize="44" fontWeight="800" data-live-count="sheets">{number(sheets, locale)}</text>
          <text x="240" y="262" textAnchor="middle" className="fill-muted" fontSize="15" data-live-count="sheets-unit">{sheets === 1 ? siteSay(locale, 'ficha aberta') : siteSay(locale, 'fichas abertas')}</text>
        </g>
        {compounds.map(({
          kind, href, label, count, unit,
        }, index) => {
          const [x, y] = cells[index]!;
          const lines = labelLines(siteSay(locale, label));
          const drop = (lines.length - 1) * 18;
          // A second line of text takes its room from the drawing.
          const [wide, tall] = drop ? [74, 47] : [92, 58];
          return (
            <a key={kind} href={href} data-live-section={kind} aria-label={`${siteSay(locale, label)}: ${number(count, locale)} ${siteSay(locale, unit)}`} className={cn('group', pitches[kind].tone)}>
              <path d={hexagon(x, y, 84)} className="fill-card transition-colors group-hover:fill-elevated" stroke="currentColor" strokeWidth="2" strokeOpacity=".7" />
              <path d={hexagon(x, y, 84)} fill="currentColor" fillOpacity=".08" />
              <CompoundArt
                kind={kind}
                weight={6}
                x={x - wide / 2}
                y={y - (drop ? 56 : 62)}
                width={wide}
                height={tall}
              />
              <text x={x} y={y + 24 - drop / 2} textAnchor="middle" className="fill-foreground" fontSize="17" fontWeight="700">
                {lines.map((line, at) => (
                  // The space keeps the two lines one name for a reader of the text.
                  <tspan key={line} x={x} dy={at ? 18 : 0}>{at < lines.length - 1 ? `${line} ` : line}</tspan>
                ))}
              </text>
              <text x={x} y={y + 44 + drop / 2} textAnchor="middle" className="fill-muted" fontSize="14" data-live-count={kind}>{`${number(count, locale)} ${siteSay(locale, unit)}`}</text>
            </a>
          );
        })}
      </svg>
    </nav>
  );
}

function Panel({
  domain, entries, wide, locale,
}: {
  domain: CompoundDomain; entries: { href: string; name: string }[]; wide: boolean; locale: Locale;
}) {
  const { text, tone, wash } = pitches[domain.kind];
  return (
    <li data-live-section={domain.kind} className={cn('public-surface flex min-w-0 flex-col overflow-hidden', wide && 'lg:col-span-2')}>
      <div className={cn('relative border-b border-border bg-gradient-to-br to-transparent px-6 py-5', wash, tone)}>
        <div className="bg-grid absolute inset-0 opacity-30" aria-hidden />
        <CompoundArt kind={domain.kind} className="relative mx-auto h-36 w-full sm:h-44" />
      </div>
      <div className="flex flex-1 flex-col p-5 sm:p-6">
        <h3 className="public-display text-xl tracking-tight">{siteSay(locale, domain.label)}</h3>
        <p className="mt-2 text-sm leading-relaxed text-muted">{siteSay(locale, text)}</p>
        {entries.length ? (
          <ul className="mt-4 flex flex-wrap gap-2" aria-label={`${siteSay(locale, 'Fichas de')} ${siteSay(locale, domain.label)}`}>
            {entries.map(({ href, name }) => (
              <li key={href} className="min-w-0 max-w-full">
                <Link href={href} className="inline-flex max-w-full items-center rounded-lg border border-border bg-background/50 px-3 text-sm hover:border-primary/50"><span className="truncate">{name}</span></Link>
              </li>
            ))}
          </ul>
        ) : null}
        <Link href={domain.href} data-domain={domain.kind} className={cn('mt-auto inline-flex items-center gap-1.5 pt-5 text-sm font-semibold hover:underline', tone)}>
          {domain.count === 1 ? siteSay(locale, 'Ver') : siteSay(locale, 'Ver as')}
          {' '}
          <span data-live-count={domain.kind}>{`${number(domain.count, locale)} ${siteSay(locale, domain.unit)}`}</span>
          <ArrowRight className="size-4" aria-hidden />
        </Link>
      </div>
    </li>
  );
}

/** Every compound catalog with its art and published entries (AC-027.1). */
export function CompoundShowcase({
  domains, showcase, stacks, locale,
}: {
  domains: HomeDomain[]; showcase: HomeShowcase; stacks: HomeStack[]; locale: Locale;
}) {
  const compounds = compoundsOf(domains);
  if (!compounds.length) return null;
  return (
    <section id="catalogos" aria-labelledby="catalogos-titulo" className="mx-auto max-w-7xl scroll-mt-20 px-4 py-16 lg:px-8 lg:py-24">
      <h2 id="catalogos-titulo" className="public-display text-2xl tracking-tight sm:text-4xl">{siteSay(locale, 'Escolha um composto. Veja tudo sobre ele.')}</h2>
      <p className="mt-4 max-w-2xl text-muted">{siteSay(locale, 'Os catálogos são abertos: busque, filtre por categoria e abra a ficha que quiser, sem cadastro.')}</p>
      <ul className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2 lg:mt-10 lg:grid-cols-4">
        {compounds.map((domain, index) => (
          <Panel
            key={domain.kind}
            domain={domain}
            locale={locale}
            wide={index === 0 || index === compounds.length - 1}
            entries={domain.kind === 'stack'
              ? stacks.slice(0, 4).map(({ slug, name }) => ({
                href: SiteLocale.publicPath(locale, `/stacks/${slug}`), name,
              }))
              : showcase
                .top(index === 0 ? 8 : 4, domain.kind)
                .map((product) => ({
                  href: publicProductHref(locale, product), name: product.name,
                }))}
          />
        ))}
      </ul>
    </section>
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
    [siteSay(locale, 'Via'), routeLabel(product.facts.primaryRoute)],
    [siteSay(locale, 'Registro CAS'), product.index?.casNumber],
    [siteSay(locale, 'Evidência'), product.facts.evidenceGrade],
    [siteSay(locale, 'Estrutura'), product.index?.hasStructure ? siteSay(locale, '3D interativa') : null],
  ].filter((fact): fact is [string, string] => Boolean(fact[1]));
  return (
    <section aria-labelledby="ficha-titulo" className="border-y border-border bg-surface">
      <div className="mx-auto grid max-w-7xl grid-cols-[minmax(0,1fr)] items-center gap-10 px-4 py-16 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-16 lg:px-8 lg:py-24">
        <div className="min-w-0">
          <h2 id="ficha-titulo" className="public-display text-2xl tracking-tight sm:text-3xl">{siteSay(locale, 'Uma ficha vale por dez abas abertas.')}</h2>
          <p className="mt-4 text-muted">{siteSay(locale, 'Classe, massa, via, sequência e estrutura na mesma página. Compare até quatro compostos e siga direto para a calculadora.')}</p>
          <Link href={publicProductHref(locale, product)} className="mt-7 inline-flex items-center gap-1.5 rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground hover:bg-primary-strong">
            {`${siteSay(locale, 'Abrir')} ${product.name}`}
            <ArrowRight className="size-4" aria-hidden />
          </Link>
        </div>
        <article className="public-surface min-w-0 p-5 sm:p-8" data-home-sheet={product.slug}>
          <h3 className="public-display text-xl tracking-tight sm:text-2xl">{product.name}</h3>
          <dl className="mt-6 grid grid-cols-[repeat(auto-fill,minmax(min(100%,9rem),1fr))] gap-x-4 gap-y-5">
            {facts.map(([label, value]) => (
              <div key={label} className="min-w-0">
                <dt className="text-xs text-muted">{label}</dt>
                <dd className="mt-1 break-words font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-7 text-xs text-muted">{`${siteSay(locale, 'Sequência')}: ${beads.length} ${siteSay(locale, 'aminoácidos')}`}</p>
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
                {item.label}
              </li>
            ))}
          </ul>
        </article>
      </div>
    </section>
  );
}
