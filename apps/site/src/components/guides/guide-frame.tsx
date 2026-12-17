import Link from 'next/link';
import type { CSSProperties, ReactNode } from 'react';
import { ArrowRight } from 'lucide-react';
import { buttonVariants, cn } from '@x-nurse/ui';
import { domainGuides } from '../../lib/domain-guides';
import type { DomainKind } from '../../lib/home-domains';

export function Heading({ id, children }: { id: string; children: ReactNode }) {
  return <h2 id={id} className="public-display px-4 text-center text-3xl sm:text-6xl">{children}</h2>;
}

/** The page of one domain guide: its toy, the domain at a glance, and short answers. */
export function GuideFrame({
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
  const { color, line } = domainGuides[kind];
  return (
    <main style={{ '--domain': color } as CSSProperties} data-design="domain-guide" data-domain-guide={kind}>
      <section className="relative overflow-hidden pb-10 pt-8" aria-labelledby="guia-titulo">
        <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(60%_55%_at_50%_35%,color-mix(in_srgb,var(--domain)_20%,transparent),transparent)]" aria-hidden />
        <h1 id="guia-titulo" className="public-display px-4 text-center text-4xl sm:text-6xl">{line}</h1>
        {toy}
        <p className="mt-8 px-4 text-center">
          <Link href={list} className={buttonVariants({ size: 'lg' })}>{action}<ArrowRight className="size-4" aria-hidden /></Link>
        </p>
      </section>
      {children}
      <section className="mx-auto max-w-3xl px-4 py-16" aria-labelledby="perguntas">
        <h2 id="perguntas" className="public-display text-3xl sm:text-5xl">Perguntas rápidas</h2>
        <dl className="mt-8 divide-y divide-border border-y border-border">
          {questions.map(([question, answer]) => (
            <div key={question} className="py-5">
              <dt className="text-lg font-semibold">{question}</dt>
              <dd className="mt-1 text-muted">{answer}</dd>
            </div>
          ))}
        </dl>
      </section>
    </main>
  );
}

/** The frame that opens a list: the color of its domain, its count, and its scene (005/FR-029). */
export function OpeningFrame({
  kind, title, total, guide = true, overlap = true, children,
}: {
  kind: DomainKind; title: string; total: number;
  /** False while the guide of the domain has nothing to show. */
  guide?: boolean;
  /** The title sits over the empty top of a 3D scene. */
  overlap?: boolean;
  children: ReactNode;
}) {
  const { color, slug } = domainGuides[kind];
  return (
    <section
      style={{ '--domain': color } as CSSProperties}
      className="overflow-hidden rounded-3xl border border-[color-mix(in_srgb,var(--domain)_35%,var(--color-border))] bg-[linear-gradient(180deg,color-mix(in_srgb,var(--domain)_16%,var(--color-card)),var(--color-surface))]"
      data-list-opening={kind}
    >
      <header className={cn('pointer-events-none relative z-10 flex flex-wrap items-start justify-between gap-4 p-6 sm:p-8', children && overlap && 'sm:-mb-32')}>
        <h1 className="public-display text-4xl sm:text-6xl"><span className="text-[var(--domain)]">{total}</span> {title}</h1>
        {guide ? <Link href={`/guia/${slug}`} className="pointer-events-auto inline-flex min-h-11 items-center gap-2 rounded-full border border-[var(--domain)] px-5 text-sm font-semibold hover:bg-[color-mix(in_srgb,var(--domain)_18%,transparent)]">Abrir o guia<ArrowRight className="size-4" aria-hidden /></Link> : null}
      </header>
      {children}
    </section>
  );
}

/** The frame of the scene that opens an item page (005/FR-030). */
export function SheetFrame({ kind, label, children }: {
  kind: DomainKind; label: string; children: ReactNode;
}) {
  return (
    <section
      aria-label={label}
      style={{ '--domain': domainGuides[kind].color } as CSSProperties}
      className="mb-6 rounded-3xl border border-[color-mix(in_srgb,var(--domain)_35%,var(--color-border))] bg-[radial-gradient(60%_80%_at_50%_30%,color-mix(in_srgb,var(--domain)_18%,transparent),transparent)] pb-5"
      data-sheet-opening={kind}
    >
      {children}
    </section>
  );
}
