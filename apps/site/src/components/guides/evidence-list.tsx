import { ExternalLink } from 'lucide-react';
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
 * What public sources say, each with its kind and the way to it (023/FR-017). `nameOf` names the
 * product a source is about; a source about a whole class says so.
 */
export function EvidenceList({ sources, nameOf }: {
  sources: readonly Source[]; nameOf?: (slug: string) => string | undefined;
}) {
  return (
    <ul className="space-y-3" data-testid="evidence">
      {sources.map(({
        productSlug, role, scope, kind, statement, sourceTitle, sourceUrl,
      }) => (
        <li key={`${productSlug} ${role} ${sourceUrl}`} className="border-l-2 border-[var(--domain)] pl-3 text-sm leading-snug">
          <span className="block">
            {scope === 'compound' && nameOf?.(productSlug) ? <strong className="font-semibold">{`${nameOf(productSlug)}: `}</strong> : null}
            {statement}
          </span>
          <a href={sourceUrl} target="_blank" rel="noreferrer" className="mt-0.5 inline-flex min-h-6 items-center gap-1.5 text-xs text-muted underline decoration-[var(--domain)] underline-offset-4 hover:text-foreground">
            {`${kinds[kind]}${scope === 'class' ? ', sobre a classe' : ''}`}
            <span className="sr-only">{`: ${sourceTitle} (abre em outra aba)`}</span>
            <ExternalLink className="size-3" aria-hidden />
          </a>
        </li>
      ))}
    </ul>
  );
}
