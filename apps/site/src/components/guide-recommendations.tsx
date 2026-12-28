import type { Locale } from '@x-nurse/i18n';
import { siteSay } from '../lib/site-say';
import { citationLink } from '../lib/citation-link';

type Recommendation = {
  id: string;
  textEn: string;
  populationEn: string;
  evidenceKindEn: string;
  citation: {
    title: string;
    journal: string | null;
    year: number | null;
    publicId: string | null;
  } | null;
};

/** Public recommendation with the stored publication fields (005/FR-026). */
export function GuideRecommendations({ recommendations, locale = 'pt' }: { recommendations: Recommendation[]; locale?: Locale }) {
  if (recommendations.length === 0) {
    return null;
  }
  return (
    <section
      id="recomendacoes"
      className="guide-section scroll-mt-24"
      data-testid="guide-recommendations"
    >
      <header className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="text-lg font-semibold">{siteSay(locale, 'What the studies report')}</h2>
        <p className="text-[11px] font-semibold uppercase tracking-wide text-accent">
          {siteSay(locale, 'Recommendations')}
        </p>
      </header>
      <ul className="divide-y divide-border border-y border-border">
        {recommendations.map((row) => {
          const href = citationLink(row.citation?.publicId ?? null);
          return (
            <li key={row.id} className="py-3 text-sm">
              <p>{row.textEn}</p>
              <p className="mt-2 text-muted">{row.populationEn}</p>
              <p className="mt-1 text-muted">{row.evidenceKindEn}</p>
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
                      {siteSay(locale, 'Open publication')}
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
