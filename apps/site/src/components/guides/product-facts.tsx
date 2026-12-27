import { ExternalLink } from 'lucide-react';
import type { ProductFact } from '@x-nurse/contracts';
import { siteSay, siteUpper } from '../../lib/site-say';
import { requestLocale } from '../../lib/site-request-locale';
import { catalog } from '../../lib/catalog';

/** The facts in the order a visitor reads them, with their names. */
const names: [ProductFact['field'], string][] = [
  ['caution', 'Cuidado'],
  ['plant', 'Planta'],
  ['constituents', 'O que contém'],
  ['tradition', 'Uso tradicional'],
  ['mechanism', 'Como age'],
  ['formula', 'Fórmula'],
  ['halfLife', 'Tempo no corpo'],
  ['route', 'Via'],
  ['regulatory', 'Situação legal'],
  ['storage', 'Como guardar'],
  ['studies', 'Quanto foi estudado'],
];

/** What public sources say about one product, each fact with its source (023/FR-018). */
export async function ProductFacts({ slug }: { slug: string }) {
  const locale = await requestLocale();

  const facts = await catalog.publicProductFacts(slug).catch(() => []);
  const rows = names.flatMap(([field, name]) => (
    facts.filter((fact) => fact.field === field).map((fact) => ({ ...fact, name }))));
  if (!rows.length) return null;
  return (
    <section className="my-4 rounded-2xl border border-border bg-card p-5" aria-labelledby="dados-com-fonte" data-testid="product-facts">
      <h2 id="dados-com-fonte" className="public-display text-xl">{siteSay(locale, 'Dados com fonte')}</h2>
      <dl className="mt-3 grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map(({
          field, name, value, sourceTitle, sourceUrl,
        }) => (
          <div key={field} data-fact={field} className="min-w-0">
            <dt className="text-sm font-semibold">{siteSay(locale, name)}</dt>
            <dd className="mt-0.5 text-sm leading-snug">
              {siteUpper(locale, value[0]!) + value.slice(1)}
              <a href={sourceUrl} target="_blank" rel="noreferrer" className="mt-0.5 flex min-h-6 w-fit max-w-full items-center gap-1.5 text-xs text-muted underline decoration-accent underline-offset-4 hover:text-foreground">
                <span className="truncate">{sourceTitle}</span>
                <span className="sr-only"> {siteSay(locale, '(abre em outra aba)')}</span>
                <ExternalLink className="size-3 shrink-0" aria-hidden />
              </a>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
