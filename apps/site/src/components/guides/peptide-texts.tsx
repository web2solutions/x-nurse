'use client';

import { Button } from '@x-nurse/ui';
import { useSiteSay } from '../site-locale-provider';

import { readPeptide, type PeptideReading } from './peptide-reading';
import { useOnDemand } from './use-on-demand';

const none: Record<string, PeptideReading> = {};

/** What a peptide is and how it acts, as published, asked for when it comes into focus. */
export function PeptideTexts({ slug }: { slug: string }) {
  const say = useSiteSay();
  const { value, failed, retry } = useOnDemand(slug, readPeptide, none);
  if (failed) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-muted">
        <p>{say('Não foi possível carregar o texto deste peptídeo.')}</p>
        <Button variant="outline" className="h-11" onClick={retry}>{say('Tentar de novo')}</Button>
      </div>
    );
  }
  if (!value) {
    return (
      <div
        aria-busy="true"
        className="h-24 animate-pulse rounded-xl bg-border/50 motion-reduce:animate-none"
      />
    );
  }
  const parts = [['O que é', value.what], ['Como age', value.how]] as const;
  return (
    <dl className="grid gap-3" data-testid="peptide-texts">
      {parts.map(([title, text]) => (text ? (
        <div key={title}>
          <dt className="text-sm font-semibold">{say(title)}</dt>
          <dd className="mt-0.5 text-sm leading-relaxed text-muted">{text}</dd>
        </div>
      ) : null))}
    </dl>
  );
}
