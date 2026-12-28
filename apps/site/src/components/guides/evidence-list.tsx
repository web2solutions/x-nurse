'use client';

import { ExternalLink } from 'lucide-react';
import { useSiteSay } from '../site-locale-provider';
import type { Source } from '../../lib/compound-scenes';

const kinds: Record<Source['kind'], string> = {
  label: 'Bula (FDA)',
  'meta-analysis': 'Meta-análise',
  trial: 'Estudo clínico',
  cohort: 'Coorte',
  review: 'Revisão',
  'case-report': 'Relato de caso',
  record: 'Registro químico',
};

/**
 * What public sources say, each with its kind and the way to it (023/FR-017). `names` maps a
 * product slug to the name a source is about; a source about a whole class says so.
 * The map is serializable so a Server Component can pass it into this Client Component.
 */
export function EvidenceList({ sources, names }: {
  sources: readonly Source[]; names?: Readonly<Record<string, string>>;
}) {
  const say = useSiteSay();

  return (
    <ul className="space-y-3" data-testid="evidence">
      {sources.map(({
        productSlug, role, scope, kind, statement, sourceTitle, sourceUrl,
      }) => (
        <li key={`${productSlug} ${role} ${sourceUrl}`} className="border-l-2 border-[var(--domain)] pl-3 text-sm leading-snug">
          <span className="block">
            {scope === 'compound' && names?.[productSlug] ? <strong className="font-semibold">{`${names[productSlug]}: `}</strong> : null}
            {statement}
          </span>
          <a href={sourceUrl} target="_blank" rel="noreferrer" className="mt-0.5 inline-flex min-h-6 items-center gap-1.5 text-xs text-muted underline decoration-[var(--domain)] underline-offset-4 hover:text-foreground">
            {`${say(kinds[kind])}${scope === 'class' ? say(', sobre a classe') : ''}`}
            <span className="sr-only">{`: ${sourceTitle} ${say('(abre em outra aba)')}`}</span>
            <ExternalLink className="size-3" aria-hidden />
          </a>
        </li>
      ))}
    </ul>
  );
}
