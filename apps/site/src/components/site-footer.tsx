import Link from 'next/link';
import { Info } from 'lucide-react';

type FooterLink = { label: string; href: string; soon?: boolean };

function Brand() {
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap">
      <span className="grid size-8 place-items-center rounded-[10px] border border-primary/50 bg-primary/15" aria-hidden>
        <svg viewBox="0 0 24 24" className="size-5" fill="none">
          <path d="M7 7l10 10M17 7L7 17" className="stroke-primary" strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="12" cy="12" r="2" className="fill-accent" />
        </svg>
      </span>
      <span className="public-display text-base font-bold tracking-tight">X-Coach</span>
    </span>
  );
}

// 005/FR-002 and the visual audit: links whose pages do not exist yet are badged "Em breve" and
// lead to the coming-soon page instead of a 404. Legal pages exist (005/FR-015). The catalog
// column is built per request from the catalogs that have a published item, and the guide and
// the news links only appear while they have a published item (XNU-154).
const learnLinks = (guide: boolean, news: boolean): FooterLink[] => [
  { label: 'Busca', href: '/busca' },
  ...(guide ? [{ label: 'Guia', href: '/guia' }] : []),
  { label: 'Reconstituição', href: '/guia/reconstituicao' },
  { label: 'Glossário', href: '/glossario' },
  ...(news ? [{ label: 'Notícias', href: '/noticias' }] : []),
];

const fixedCols = (guide: boolean, news: boolean): { title: string; links: FooterLink[] }[] => [
  {
    title: 'Aprender',
    links: learnLinks(guide, news),
  },
  {
    title: 'Treino',
    links: [
      // 007/FR-015: both real catalogs remain reachable pre-launch with noindex.
      { label: 'Exercícios', href: '/exercicios' },
      { label: 'Programas', href: '/programas' },
    ],
  },
  {
    title: 'X-Coach',
    links: [
      { label: 'Sobre', href: '/em-breve?de=sobre', soon: true },
      { label: 'Afiliados', href: '/em-breve?de=afiliados', soon: true },
      { label: 'Termos de uso', href: '/termos' },
      { label: 'Privacidade', href: '/privacidade' },
    ],
  },
];

/**
 * The single health notice of every page (005/FR-021). It lives only here so no page shows it
 * twice; pages do not render their own copy.
 */
function HealthNotice() {
  return (
    <div role="note" className="flex gap-3 rounded-lg border border-accent/25 bg-accent/5 p-4 text-xs leading-relaxed text-muted">
      <Info className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
      <p>
        <strong className="font-medium text-foreground">Conteúdo informativo.</strong> O X-Coach registra e calcula; não prescreve
        nem substitui orientação médica. Nenhuma faixa de dose descrita no catálogo é uma recomendação de uso. Saiba mais nos{' '}
        <Link href="/termos" className="text-primary hover:underline">Termos de uso</Link> e na{' '}
        <Link href="/privacidade" className="text-primary hover:underline">Política de privacidade</Link>.
      </p>
    </div>
  );
}

export function SiteFooter({ catalogs, guide, news }: {
  catalogs: FooterLink[]; guide: boolean; news: boolean;
}) {
  const cols = [
    { title: 'Catálogo', links: [...catalogs, { label: 'Calculadoras', href: '/calculadoras' }] },
    ...fixedCols(guide, news),
  ];
  return (
    <footer className="relative mt-20 border-t border-border bg-surface" data-design="public-footer">
      <div className="pointer-events-none absolute inset-0 bg-grid opacity-20" aria-hidden />
      <div className="relative mx-auto grid max-w-7xl grid-cols-1 gap-8 px-4 py-10 sm:grid-cols-2 lg:grid-cols-[1.2fr_repeat(4,1fr)] lg:gap-10 lg:py-14 lg:px-8">
        <div className="space-y-3 sm:col-span-2 lg:col-span-1">
          <Brand />
          <p className="max-w-xs text-sm text-muted">Estoque, reconstituição, protocolos e doses em um só lugar, para você e seu grupo. Gratuito.</p>
        </div>
        {cols.map((c) => (
          <div key={c.title} className="min-w-0">
            <h2 className="mb-3 text-xs font-medium uppercase tracking-wider text-muted">{c.title}</h2>
            <ul className="space-y-2 text-sm">
              {c.links.map((l) => (
                <li key={l.label} className="flex min-w-0 flex-wrap items-center gap-2">
                  <Link href={l.href} className="text-muted hover:text-foreground">{l.label}</Link>
                  {l.soon ? (
                    <span className="rounded border border-border bg-elevated px-1.5 py-px text-[10px] font-medium uppercase tracking-wide text-muted">Em breve</span>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="mx-auto max-w-7xl px-4 pb-8 lg:px-8">
        <HealthNotice />
        <p className="mt-6 text-xs text-muted">© 2026 X-Coach</p>
      </div>
    </footer>
  );
}
