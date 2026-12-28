import { notFound } from 'next/navigation';
import type { CSSProperties } from 'react';
import { ArrowRight } from 'lucide-react';
import { buttonVariants } from '@x-nurse/ui';
import { residueLegend } from '@x-nurse/ui/residues';
import Link from '../page-link';
import { siteSay } from '../../lib/site-say';
import { catalog } from '../../lib/catalog';
import { requestLocale } from '../../lib/site-request-locale';
import SiteLocale from '../../lib/site-locale';
import {
  accentOf,
  domainGuides, drawnChains, guideChains, residueShares,
} from '../../lib/domain-guides';
import { ChainSizes } from './chain-sizes';
import { PeptideStage } from './peptide-stage';

const questions: [string, string][] = [
  ['O que é um peptídeo?', 'Uma corrente curta de aminoácidos. Troque uma conta de lugar e vira outro peptídeo.'],
  ['O desenho é a forma real?', 'É a ordem real das contas. A estrutura em 3D, quando publicada, está na ficha.'],
  ['Por que alguns não aparecem aqui?', 'São misturas ou têm a sequência publicada em parte. A ficha deles está na lista.'],
];

/** The guide of the peptide domain (005/FR-028). */
export async function PeptideGuidePage() {
  const products = await catalog.publicProducts('peptide');
  if (products.length === 0) notFound();
  const locale = await requestLocale();
  const chains = drawnChains(products, locale);
  const featured = guideChains(products, 12, locale);
  const shortest = chains[0];
  const longest = chains.at(-1);
  const shares = residueShares(chains);
  return (
    <main style={{ '--domain': accentOf(domainGuides.peptide.color) } as CSSProperties} data-design="domain-guide" data-domain-guide="peptide">
      <section className="relative overflow-hidden pb-6 pt-6" aria-labelledby="guia-titulo">
        <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(60%_55%_at_50%_35%,color-mix(in_srgb,var(--domain)_20%,transparent),transparent)]" aria-hidden />
        <h1 id="guia-titulo" className="public-display px-4 text-center text-4xl sm:text-5xl">{domainGuides.peptide.line}</h1>
        {featured.length ? <PeptideStage chains={featured} /> : null}
        <p className="mt-4 px-4 text-center">
          <Link href={SiteLocale.publicPath(locale, '/peptideos')} className={buttonVariants({ size: 'lg' })}>{siteSay(locale, 'Ver os')} {products.length} {siteSay(locale, 'peptídeos')}<ArrowRight className="size-4" aria-hidden /></Link>
        </p>
      </section>

      {shortest && longest && shortest !== longest ? (
        <section className="overflow-hidden bg-[linear-gradient(180deg,transparent,color-mix(in_srgb,var(--domain)_14%,var(--color-surface))_45%,transparent)] py-16" aria-labelledby="tamanhos">
          <h2 id="tamanhos" className="public-display px-4 text-center text-3xl sm:text-6xl">{siteSay(locale, 'De')} {shortest.tokens.length} a {longest.tokens.length}{siteSay(locale, '. Arraste.')}</h2>
          <ChainSizes chains={chains} />
        </section>
      ) : null}

      {shares.length ? (
        <section className="mx-auto max-w-7xl px-4 py-16 lg:px-8" aria-labelledby="cores">
          <h2 id="cores" className="public-display text-center text-3xl sm:text-6xl">{siteSay(locale, 'Cinco cores. Leia qualquer um.')}</h2>
          <ul className="mt-10 flex flex-wrap items-end justify-center gap-x-8 gap-y-10">
            {shares.map(({ kind, names, share }) => (
              <li key={kind} className="w-40 text-center">
                <span
                  className="mx-auto block rounded-full shadow-[inset_-0.9rem_-1.1rem_2rem_rgb(0_0_0/0.35)]"
                  style={{
                    width: `${4 + share * 20}rem`,
                    maxWidth: '100%',
                    aspectRatio: 1,
                    background: `radial-gradient(circle at 32% 26%, #ffffff, ${residueLegend[kind].color} 34%)`,
                  }}
                  aria-hidden
                />
                <span className="public-display mt-4 block text-3xl" style={{ color: residueLegend[kind].color }}>{Math.round(share * 100)}%</span>
                <h3 className="font-semibold">{siteSay(locale, residueLegend[kind].label)}</h3>
                <p className="mt-1 text-xs text-muted">{names.join(', ')}</p>
              </li>
            ))}
          </ul>
          <p className="mt-8 text-center text-sm text-muted">{siteSay(locale, 'Parte de cada cor nas')} {chains.length} {siteSay(locale, 'correntes desta página.')}</p>
        </section>
      ) : null}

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
        <p className="mt-8 flex flex-wrap gap-3">
          <Link href={SiteLocale.publicPath(locale, '/peptideos')} className={buttonVariants({ size: 'lg' })}>{siteSay(locale, 'Abrir a lista')}</Link>
          <Link href={SiteLocale.publicPath(locale, '/guia/reconstituicao')} className={buttonVariants({ size: 'lg', variant: 'outline' })}>{siteSay(locale, 'Preparar o frasco')}</Link>
        </p>
      </section>
    </main>
  );
}
