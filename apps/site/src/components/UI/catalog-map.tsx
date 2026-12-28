import type { Locale } from '@x-nurse/i18n';
import Link from '../page-link';
import { siteSay } from '../../lib/site-say';

/** Each bar represents a real count in the currently published catalog, not a health outcome. */
export function CatalogMap({
  entries, total, base, locale = 'pt',
}: {
  entries: Array<{ slug: string; name: string; count: number }>;
  total: number;
  base: string;
  locale?: Locale;
}) {
  if (!total) return null;
  return (
    <details className="public-surface mt-6 p-5">
      <summary className="cursor-pointer text-sm font-semibold">{siteSay(locale, 'Explore por categoria')} <span className="ml-2 font-normal text-muted">{total} {total === 1 ? siteSay(locale, 'item publicado') : siteSay(locale, 'itens publicados')}</span></summary>
      <p className="mt-3 text-xs text-muted">{siteSay(locale, 'Quantidade de fichas publicadas em cada categoria. Selecione uma para filtrar.')}</p>
      <ul className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {entries.map((entry) => (
          <li key={entry.slug}>
            <Link href={`${base}?categoria=${encodeURIComponent(entry.slug)}`} className="block rounded-lg p-2 hover:bg-elevated focus-visible:bg-elevated">
              <span className="flex justify-between gap-3 text-sm"><span>{entry.name}</span><span className="font-mono text-primary">{entry.count} {entry.count === 1 ? siteSay(locale, 'item') : siteSay(locale, 'itens')}</span></span>
              <span className="mt-2 block h-2 overflow-hidden rounded-full bg-background" aria-hidden><span className="block h-full rounded-full bg-primary" style={{ width: `${(entry.count / total) * 100}%` }} /></span>
            </Link>
          </li>
        ))}
      </ul>
    </details>
  );
}
