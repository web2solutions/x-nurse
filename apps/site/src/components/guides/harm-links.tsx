import type { CSSProperties } from 'react';
import type { Locale } from '@x-nurse/i18n';
import { ArrowRight } from 'lucide-react';
import Link from '../page-link';
import { siteSay } from '../../lib/site-say';
import type { Product } from '../../lib/catalog';
import { harmSignals, type Signal } from '../../lib/compound-scenes';
import { accentOf, domainGuides } from '../../lib/domain-guides';
import { harmCatalog, noHarm } from '../../lib/harm-control';
import { harmOf } from '../../lib/harm-use';
import { requestLocale } from '../../lib/site-request-locale';
import SiteLocale from '../../lib/site-locale';
import { EvidenceList } from './evidence-list';

/** The most items one collateral names on a sheet; the list holds them all. */
const SHOWN = 6;

function Collateral({
  signal, of, href, locale,
}: {
  signal: Signal;
  /** The item of the sheet, when the sheet is one of harm control. */
  of: Product;
  href: string;
  locale: Locale;
}) {
  const own = signal.items.find(({ slug }) => slug === of.slug);
  const others = signal.items.filter((item) => item !== own);
  const said = [...signal.sources, ...signal.limits]
    .filter(({ productSlug }) => productSlug === of.slug);
  return (
    <div className="min-w-0">
      <Link href={href} className="inline-flex min-h-11 items-center gap-2 text-lg font-semibold text-[var(--domain)] hover:underline">
        {signal.label}<ArrowRight className="size-4" aria-hidden />
      </Link>
      {own?.via ? <p className="text-sm text-muted">{`Age na causa: ${own.via}.`}</p> : null}
      {own?.lines.map((line) => <p key={line} className="text-sm text-muted">{line}</p>)}
      {said.length ? <div className="mt-2"><EvidenceList sources={said} /></div> : null}
      {others.length ? (
        <>
        <p className="mt-3 text-sm font-semibold">{own ? siteSay(locale, 'Também se usa') : 'O que se usa'}</p>
        <ul className="mt-2 flex flex-wrap gap-2" aria-label={own ? `Outros em ${signal.label}` : `O que se usa em ${signal.label}`}>
          {others.slice(0, SHOWN).map((item) => (
            <li key={item.slug}>
              <Link href={item.href} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border px-4 text-sm hover:border-[var(--domain)]">
                {item.name}<span className="text-xs text-muted">{item.via ? `via ${item.via}` : item.kind}</span>
              </Link>
            </li>
          ))}
        </ul>
        </>
      ) : null}
    </div>
  );
}

/**
 * Where a sheet stands in harm control (023/AC-008.4, AC-016.3). An item of the domain shows its
 * collaterals and what else is used for each; a steroid or a SARM named by a record shows its
 * collaterals and what is used for them. Nothing for any other sheet.
 */
export async function HarmLinks({ product }: { product: Product }) {
  const locale = await requestLocale();
  const domain = await harmCatalog().catch(() => noHarm);
  const compound = domain.compounds.find(({ slug }) => slug === product.slug);
  const own = compound ? harmOf(domain, compound) : domain;
  const signals = harmSignals(own.items, own, locale).filter((signal) => (
    compound || signal.items.some(({ slug }) => slug === product.slug)));
  if (!signals.length) return null;
  const query = compound ? `uso=${compound.slug}&` : '';
  return (
    <section
      className="my-4 rounded-2xl border border-[color-mix(in_srgb,var(--domain)_45%,var(--color-border))] bg-card p-5"
      style={{ '--domain': accentOf(domainGuides.supply.color) } as CSSProperties}
      aria-labelledby="usado-em"
      data-testid="harm-links"
    >
      <h2 id="usado-em" className="public-display text-xl">{compound ? `Colaterais com ${product.name}, e o que se usa` : siteSay(locale, 'Usado para controlar')}</h2>
      <div className="mt-3 grid gap-5 lg:grid-cols-2">
        {signals.map((signal) => (
          <Collateral
            key={signal.key}
            signal={signal}
            of={product}
            href={`${SiteLocale.publicPath(locale, '/controle-de-danos')}?${query}faixa=${signal.key}`}
            locale={locale}
          />
        ))}
      </div>
    </section>
  );
}
