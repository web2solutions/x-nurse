import { citationLink } from '../lib/citation-link';

type Recommendation = {
  id: string;
  textPt: string;
  populationPt: string;
  evidenceKindPt: string;
  citation: {
    title: string;
    journal: string | null;
    year: number | null;
    publicId: string | null;
  } | null;
};

/** Public recommendation with the stored publication fields (005/FR-026). */
export function GuideRecommendations({ recommendations }: { recommendations: Recommendation[] }) {
  if (recommendations.length === 0) {
    return null;
  }
  return (
    <section id="recomendacoes" className="guide-section scroll-mt-24" data-testid="guide-recommendations">
      <header className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="text-lg font-semibold">O que os estudos relatam</h2>
        <p className="text-[11px] font-semibold uppercase tracking-wide text-accent">Recomendações</p>
      </header>
      <ul className="divide-y divide-border border-y border-border">
        {recommendations.map((row) => {
          const href = citationLink(row.citation?.publicId ?? null);
          return (
            <li key={row.id} className="py-3 text-sm">
              <p>{row.textPt}</p>
              <p className="mt-2 text-muted">{row.populationPt}</p>
              <p className="mt-1 text-muted">{row.evidenceKindPt}</p>
              {row.citation ? (
                <p className="mt-2 font-semibold">
                  {row.citation.title}
                  <span className="mt-1 block font-normal text-muted">
                    {[row.citation.journal, row.citation.year, row.citation.publicId]
                      .filter((part) => part !== null && part !== '')
                      .join(' · ')}
                  </span>
                  {href ? (
                    <a
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-2 inline-block font-normal text-accent hover:underline"
                    >
                      Abrir publicação
                    </a>
                  ) : null}
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
