import type { ReactNode } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { cn } from '@x-nurse/ui';
import Link from './page-link';
import { siteNumber, siteSay } from '../lib/site-say';
import { publishedArticles, publishedNews } from '../lib/editorial';
import type { DomainKind, HomeDomain } from '../lib/home-domains';
import { requestLocale } from '../lib/site-request-locale';
import SiteLocale from '../lib/site-locale';
import { RoleEmblem } from './home-art';

type OpenPage = {
  href: string; title: string; text: ReactNode; tone: string; art: ReactNode; wide?: boolean;
};

const stroke = {
  stroke: 'currentColor', strokeWidth: 2.5, strokeLinecap: 'round', strokeLinejoin: 'round',
} as const;
const artClass = 'h-auto w-full max-w-60';

function Art({ children }: { children: ReactNode }) {
  return <svg viewBox="0 0 220 140" fill="none" aria-hidden className={artClass} {...stroke}>{children}</svg>;
}

/** A U-100 syringe over the curve of a half-life. */
const calculatorArt = (
  <Art>
    <path d="M20 124h180M20 124V20" strokeOpacity=".4" />
    <path d="M20 40c34 4 34 62 66 66M86 106V58c30 4 32 46 62 50M148 108V68c20 4 26 28 48 32" strokeOpacity=".6" />
    <g className="catalog-slide">
      <rect x="62" y="24" width="104" height="26" rx="5" className="fill-card" />
      <rect x="64" y="26" width="56" height="22" rx="3" fill="currentColor" fillOpacity=".35" stroke="none" />
      <path d="M120 24v26M62 37H44M44 26v22M166 31h10v12h-10M176 37h28M78 24v8M92 24v12M106 24v8M134 24v12M148 24v8" />
    </g>
  </Art>
);

const compareArt = (
  <Art>
    {[16, 64, 112, 160].map((x, index) => (
      <g key={x}>
        <rect x={x} y="22" width="42" height="98" rx="9" fill="currentColor" fillOpacity={index === 1 ? 0.3 : 0.1} />
        <circle cx={x + 21} cy="44" r="9" fill="currentColor" fillOpacity=".3" />
        <path d={`M${x + 10} 68h22M${x + 10} 84h${[14, 22, 10, 18][index]}M${x + 10} 100h${[20, 12, 22, 14][index]}`} />
      </g>
    ))}
  </Art>
);

const guideArt = (
  <Art>
    <path d="M42 24h30v14l10 12v60a10 10 0 0 1-10 10H42a10 10 0 0 1-10-10V50l10-12Z" fill="currentColor" fillOpacity=".12" />
    <path d="M32 84h50v26a10 10 0 0 1-10 10H42a10 10 0 0 1-10-10Z" fill="currentColor" fillOpacity=".35" stroke="none" />
    <path d="M102 72h22m-8-9 9 9-9 9" />
    {[34, 72, 110].map((y, index) => (
      <g key={y}>
        <circle cx="150" cy={y} r="10" fill="currentColor" fillOpacity={0.4 - index * 0.12} />
        <path d={`M170 ${y}h${[34, 26, 30][index]}`} strokeOpacity=".6" />
      </g>
    ))}
  </Art>
);

const glossaryArt = (
  <Art>
    <path d="M110 34C88 20 58 20 28 28v88c30-8 60-8 82 6 22-14 52-14 82-6V28c-30-8-60-8-82 6Z" fill="currentColor" fillOpacity=".12" />
    <path d="M110 34v88M46 50h44M46 68h34M46 86h40M130 50h44M130 68h28M130 86h38" />
  </Art>
);

const newsArt = (
  <Art>
    <rect x="30" y="22" width="130" height="98" rx="9" fill="currentColor" fillOpacity=".12" />
    <path d="M160 46h30v62a12 12 0 0 1-24 0" />
    <rect x="44" y="38" width="44" height="34" rx="5" fill="currentColor" fillOpacity=".35" />
    <path d="M102 42h42M102 56h42M102 70h30M44 88h100M44 104h74" />
  </Art>
);

const articleArt = (
  <Art>
    <rect x="54" y="16" width="112" height="110" rx="10" fill="currentColor" fillOpacity=".12" />
    <path d="M72 38h60M72 56h76M72 72h76M72 88h48" />
    <path d="M128 92h24v38l-12-9-12 9Z" fill="currentColor" fillOpacity=".4" />
  </Art>
);

/** Every other public page, sold by what the visitor does there (005/FR-027). */
export async function OpenPages({ domains }: { domains: HomeDomain[] }) {
  // 005/FR-002: a page without published content is never linked.
  const [articles, news, locale] = await Promise.all([
    publishedArticles(), publishedNews(), requestLocale(),
  ]);
  const publicHref = (path: string) => SiteLocale.publicPath(locale, path);
  const counted = (kind: DomainKind, page: (total: ReactNode) => OpenPage): OpenPage[] => domains
    .filter((domain) => domain.kind === kind)
    .map((domain) => page(
      <span data-live-count={kind}>{`${siteNumber(locale, domain.count)} ${siteSay(locale, domain.unit)}`}</span>,
    ));
  const comparable = domains.some(({ kind }) => kind === 'peptide');
  const pages: OpenPage[] = [
    {
      href: publicHref('/calculadoras'),
      title: siteSay(locale, 'Calculadoras'),
      text: siteSay(locale, 'Concentração, seringa U-100, conversão de unidades, data de descarte e meia-vida. O desenho muda junto com os seus números.'),
      tone: 'text-accent',
      art: calculatorArt,
      wide: true,
    },
    ...counted('food', (total) => ({
      href: publicHref('/alimentos'), title: siteSay(locale, 'Alimentos'), text: <>{total} {siteSay(locale, 'com a composição por 100 g.')}</>, tone: 'text-success', art: <RoleEmblem role="nutrition" className={artClass} />,
    })),
    ...counted('exercise', (total) => ({
      href: publicHref('/exercicios'), title: siteSay(locale, 'Exercícios'), text: <>{total} {siteSay(locale, 'para montar o seu treino.')}</>, tone: 'text-accent', art: <RoleEmblem role="training" className={artClass} />,
    })),
    ...counted('program', (total) => ({
      href: publicHref('/programas'), title: siteSay(locale, 'Programas'), text: <>{total} {siteSay(locale, 'de treino, dia a dia, prontos para abrir.')}</>, tone: 'text-performance', art: <RoleEmblem role="performance" className={artClass} />,
    })),
    ...(comparable ? [{
      href: publicHref('/peptideos'), title: siteSay(locale, 'Comparador'), text: siteSay(locale, 'Marque até quatro fichas e veja lado a lado.'), tone: 'text-info', art: compareArt,
    }] : []),
    {
      href: publicHref('/guia/reconstituicao'), title: siteSay(locale, 'Guia de reconstituição'), text: siteSay(locale, 'O preparo ilustrado, passo a passo.'), tone: 'text-warning', art: guideArt,
    },
    {
      href: publicHref('/glossario'), title: siteSay(locale, 'Glossário'), text: siteSay(locale, 'Os termos das fichas em linguagem simples.'), tone: 'text-info', art: glossaryArt,
    },
    ...(articles.length ? [{
      href: publicHref('/guia'), title: siteSay(locale, 'Guia'), text: siteSay(locale, 'Artigos da equipe para ler com calma.'), tone: 'text-success', art: articleArt,
    }] : []),
    ...(news.length ? [{
      href: publicHref('/noticias'), title: siteSay(locale, 'Notícias'), text: siteSay(locale, 'O que há de novo, com a fonte de cada item.'), tone: 'text-accent', art: newsArt,
    }] : []),
  ];
  return (
    <section aria-labelledby="paginas-titulo" data-home-pages className="mx-auto max-w-7xl px-4 py-16 lg:px-8 lg:py-24">
      <h2 id="paginas-titulo" className="public-display text-2xl tracking-tight sm:text-4xl">{siteSay(locale, 'Abra e use agora.')}</h2>
      <p className="mt-4 max-w-2xl text-muted">{siteSay(locale, 'Calcule, compare e aprenda direto no navegador, de graça.')}</p>
      <ul className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2 lg:mt-10 lg:grid-cols-4">
        {pages.map(({
          href, title, text, tone, art, wide,
        }) => (
          <li key={title} data-live-section={href} className={cn('min-w-0', wide && 'sm:col-span-2')}>
            <Link href={href} className="public-surface public-surface-hover group flex h-full flex-col p-5">
              <span className={cn('flex justify-center', tone)}>{art}</span>
              <span className="mt-4 flex items-center justify-between gap-3 font-semibold">
                {title}
                <ArrowUpRight className="size-4 shrink-0 text-muted group-hover:text-primary" aria-hidden />
              </span>
              <span className="mt-1 block text-sm leading-relaxed text-muted">{text}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
