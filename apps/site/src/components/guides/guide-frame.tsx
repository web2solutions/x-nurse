import Link from 'next/link';
import type { CSSProperties, ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import { buttonVariants, cn } from '@x-nurse/ui';
import type { Locale } from '@x-nurse/i18n';
import { requestLocale } from '../../lib/site-request-locale';
import { accentOf, domainGuides } from '../../lib/domain-guides';
import type { DomainKind } from '../../lib/home-domains';
import { siteSay } from '../../lib/site-say';
import SiteLocale from '../../lib/site-locale';
import { guideStage, sheetStage } from './guide-stage';

export { guideStage, sheetStage };

export function Heading({ id, children }: { id: string; children: ReactNode }) {
  return <h2 id={id} className="public-display px-4 text-center text-3xl sm:text-6xl">{children}</h2>;
}

/** The page of one domain guide: its toy, the domain at a glance, and short answers. */
export async function GuideFrame({
  kind, list, action, toy, questions, children,
}: {
  kind: DomainKind;
  list: string;
  /** The button that opens the list, with the published count. */
  action: string;
  toy: ReactNode;
  questions: [string, string][];
  children: ReactNode;
}) {
  const locale = await requestLocale();

  const { color, line } = domainGuides[kind];
  return (
    <main style={{ '--domain': color } as CSSProperties} data-design="domain-guide" data-domain-guide={kind}>
      <section className="relative overflow-hidden pb-6 pt-6" aria-labelledby="guia-titulo">
        <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(60%_55%_at_50%_35%,color-mix(in_srgb,var(--domain)_20%,transparent),transparent)]" aria-hidden />
        <h1 id="guia-titulo" className="public-display px-4 text-center text-4xl sm:text-5xl">{line}</h1>
        {toy}
        <p className="mt-4 px-4 text-center">
          <Link href={list} className={buttonVariants({ size: 'lg' })}>{action}<ArrowRight className="size-4" aria-hidden /></Link>
        </p>
      </section>
      {children}
      <section className="mx-auto max-w-3xl px-4 py-16" aria-labelledby="perguntas">
        <h2 id="perguntas" className="public-display text-3xl sm:text-5xl">{siteSay(locale, 'Perguntas rápidas')}</h2>
        <dl className="mt-8 divide-y divide-border border-y border-border">
          {questions.map(([question, answer]) => (
            <div key={question} className="py-5">
              <dt className="text-lg font-semibold">{siteSay(locale, question)}</dt>
              <dd className="mt-1 text-muted">{siteSay(locale, answer)}</dd>
            </div>
          ))}
        </dl>
      </section>
    </main>
  );
}

/** The frame that opens a list: the color of its domain, its count, and its scene (005/FR-029). */
export function OpeningFrame({
  kind, title, total, lead = '', about = '', guide = true, overlap = true, tools = null, locale = 'pt', children,
}: {
  kind: DomainKind; title: string; total: number;
  /** What to do here; it holds the count, so the title goes without it. */
  lead?: string;
  /** What the visitor gets here, under the count. */
  about?: string;
  /** False while the guide of the domain has nothing to show. */
  guide?: boolean;
  /** The title sits over the empty top of a 3D scene. */
  overlap?: boolean;
  /** The filters of the scene, below the title. */
  tools?: ReactNode;
  locale?: Locale;
  children: ReactNode;
}) {
  const { color, slug } = domainGuides[kind];
  return (
    <section
      style={{ '--domain': accentOf(color) } as CSSProperties}
      className={cn(
        'overflow-hidden rounded-3xl border border-[color-mix(in_srgb,var(--domain)_35%,var(--color-border))] bg-[linear-gradient(180deg,color-mix(in_srgb,var(--domain)_16%,var(--color-card)),var(--color-surface))]',
        kind === 'peptide' && 'md:has-[[data-focused=false]]:flex md:has-[[data-focused=false]]:max-h-[calc(100svh-5.75rem)] md:has-[[data-focused=false]]:flex-col',
      )}
      data-list-opening={kind}
    >
      <header className={cn('pointer-events-none relative z-10 flex shrink-0 items-start justify-between gap-4 p-4 sm:p-5', !about && 'flex-wrap', children && overlap && 'sm:-mb-32', kind === 'peptide' && 'md:p-3')}>
        <div className="min-w-0">
          <h1 className={cn('public-display text-3xl', kind === 'peptide' ? 'sm:text-4xl' : 'sm:text-5xl')}>{lead ? null : <><span className="text-[var(--domain)]">{total}</span>{' '}</>}{title}</h1>
          {lead ? <p className="mt-1 text-sm text-muted sm:text-base">{lead}</p> : null}
          {about ? <p className="mt-1 text-muted max-md:hidden">{about}</p> : null}
        </div>
        {guide ? <Link href={SiteLocale.publicPath(locale, `/guia/${slug}`)} aria-label={siteSay(locale, 'Abrir o guia')} className="pointer-events-auto inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border border-[var(--domain)] px-5 text-sm font-semibold hover:bg-[color-mix(in_srgb,var(--domain)_18%,transparent)]">{about ? <span className="md:hidden">{siteSay(locale, 'Guia')}</span> : null}<span className={cn(about && 'max-md:hidden')}>{siteSay(locale, 'Abrir o guia')}</span><ArrowRight className="size-4" aria-hidden /></Link> : null}
        {tools ? <div className="pointer-events-auto basis-full">{tools}</div> : null}
      </header>
      {children}
    </section>
  );
}

/**
 * The hero of an item page: its name and its scene in one block (005/FR-030, FR-032). A wide
 * scene takes the full width below the name. Columns align to the start so short copy does not
 * float in the height of the scene.
 */
export function SheetHero({
  kind, scene, wide = false, stretch = false, fit = false, below = null, children,
}: {
  /** Null for a type without a world of its own: the hero takes the color of the brand. */
  kind: DomainKind | null;
  scene: ReactNode;
  wide?: boolean;
  /** The scene grows with the name column, so a short plate does not leave the hero empty. */
  stretch?: boolean;
  /** Tighter spaces, so the hero of an item fits a laptop screen; a longer text makes it grow. */
  fit?: boolean;
  /** Full width under the name and the scene. */
  below?: ReactNode;
  children: ReactNode;
}) {
  return (
    <header
      style={{
        '--domain': kind ? domainGuides[kind].color : 'var(--color-primary)',
        background: 'radial-gradient(60% 90% at 78% 30%, color-mix(in srgb, var(--domain) 20%, transparent), transparent), linear-gradient(150deg, color-mix(in srgb, var(--domain) 9%, var(--color-card)), var(--color-surface))',
      } as CSSProperties}
      className={cn(
        'public-hero overflow-clip',
        fit
          ? 'p-4 sm:p-5 lg:flex lg:flex-col'
          : 'p-5 sm:p-6',
      )}
      data-sheet-hero={kind ?? 'other'}
    >
      <div className={cn(
        'relative z-10 grid gap-5',
        !wide && 'lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]',
        stretch ? 'lg:items-stretch' : 'lg:items-start',
        fit && 'lg:flex-1',
      )}
      >
        <div className="min-w-0">{children}</div>
        {scene}
      </div>
      {below === null ? null : (
        <div className={cn('relative z-10 mt-5', fit && 'lg:mt-4 lg:shrink-0')}>{below}</div>
      )}
    </header>
  );
}

/** The scene of an item, inside its hero (005/FR-030). */
export function SheetFrame({ kind, label, children }: {
  kind: DomainKind; label: string; children: ReactNode;
}) {
  return (
    <section aria-label={label} className="h-full min-w-0" data-sheet-opening={kind}>
      {children}
    </section>
  );
}
