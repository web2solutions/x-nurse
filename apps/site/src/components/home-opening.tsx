'use client';

import { useState, type ReactNode } from 'react';
import { cn } from '@x-nurse/ui';
import {
  BenchStage, type BenchAct, type BenchLabel, type BenchSpec, type BenchStills,
} from '@x-nurse/ui/bench';
import drawn from '../assets/home-bench.json';
import type { HomeDomain } from '../lib/home-domains';
import { CatalogShelf } from './catalog-shelf';
import { useSiteLocale, useSiteSay } from './site-locale-provider';

const picture = (act: BenchAct, mode: 'dark' | 'light') => `/home/bench-${act}-${mode}.webp?v=${drawn.mark}`;
const both = (act: BenchAct) => ({ dark: picture(act, 'dark'), light: picture(act, 'light') });
const stills: BenchStills = {
  pictures: { eat: both('eat'), take: both('take'), train: both('train') },
  spots: drawn.spots as unknown as BenchStills['spots'],
};

const tones: Record<BenchAct, string> = {
  eat: '[--act:var(--domain-food)]',
  take: '[--act:var(--domain-compounds)]',
  train: '[--act:var(--domain-training)]',
};

/** A verb without a published catalog stays in the sentence as a word. */
const kindsOf: Record<BenchAct, readonly HomeDomain['kind'][]> = {
  eat: ['food'],
  take: ['peptide', 'steroid', 'SARM', 'supplement', 'supply', 'stack'],
  train: ['exercise', 'program'],
};

/** The opening of the home page: one sentence whose verbs move one scene (005/FR-050). */
export function HomeOpening({
  spec, labels, domains, children,
}: {
  spec: BenchSpec;
  labels: BenchLabel[];
  domains: HomeDomain[];
  /** What stands under the sentence: the search and the ways in. */
  children: ReactNode;
}) {
  const say = useSiteSay();
  const locale = useSiteLocale();
  const [act, setAct] = useState<BenchAct>('eat');
  const verb = (own: BenchAct, word: string) => (
    domains.some(({ kind }) => kindsOf[own].includes(kind)) ? (
      <button
        type="button"
        aria-pressed={act === own}
        onClick={() => setAct(own)}
        className={cn(
          'border-b-[3px] leading-[1.02] transition-colors motion-reduce:transition-none',
          '[font-family:var(--font-display)]! [letter-spacing:inherit]!',
          act === own ? 'border-solid border-[var(--act)] text-[var(--act)]' : 'border-dashed border-input text-foreground hover:text-[var(--act)]',
          tones[own],
        )}
      >
        {say(word)}
      </button>
    ) : say(word)
  );
  return (
    <section
      data-design="public-home-hero"
      className={cn('relative flex flex-col overflow-hidden border-b border-border lg:h-[calc(100dvh-4.1rem)] lg:max-h-[56rem] lg:min-h-[39rem]', tones[act])}
    >
      <div
        className="absolute inset-0 transition-opacity [background:radial-gradient(46rem_26rem_at_72%_74%,color-mix(in_srgb,var(--act)_17%,transparent),transparent_70%)]"
        aria-hidden
      />
      <div className="relative flex min-h-0 flex-1 flex-col lg:block">
        <h1 className="public-display relative z-10 px-4 pt-6 text-[1.75rem] sm:text-4xl lg:w-[48%] lg:max-w-[44rem] lg:pl-8 lg:pr-0 lg:pt-[clamp(1.5rem,7dvh,4.5rem)] lg:text-[clamp(2.4rem,4vw,3.6rem)]">
          {say('O que você')}{' '}{verb('eat', 'come')},{' '}{verb('take', 'toma')}{locale === 'en' ? ',' : ''}{' '}{say('e')}{' '}{verb('train', 'treina')}.
          {' '}<br />{say('Um só coach.')}
        </h1>
        <BenchStage
          spec={spec}
          act={act}
          labels={labels}
          stills={stills}
          className="z-0 w-full max-lg:mx-auto max-lg:max-w-2xl lg:absolute lg:inset-y-0 lg:right-0 lg:w-[62%]"
        />
        <div className="relative z-10 px-4 pb-8 pt-6 lg:w-[42%] lg:max-w-[36rem] lg:pb-4 lg:pl-8 lg:pr-0">{children}</div>
      </div>
      <CatalogShelf domains={domains} act={act} />
    </section>
  );
}
