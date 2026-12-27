import Link from 'next/link';
import { cn } from '@x-nurse/ui';
import type { Locale } from '@x-nurse/i18n';
import type { Band } from '../../lib/list-bands';
import { siteSay } from '../../lib/site-say';

/** The bands of a scene as links: one narrows the scene and the list below it (005/AC-029.4). */
export function BandFilter({
  label, bands, band, total, to, locale,
}: {
  label: string; bands: Band[]; band: string; total: number;
  to: (key: string) => string; locale: Locale;
}) {
  if (!bands.length) return null;
  const all = [
    { key: '', label: siteSay(locale, 'Todos'), count: total },
    ...bands.map((one) => ({ ...one, label: siteSay(locale, one.label) })),
  ];
  return (
    <nav aria-label={label} className="flex flex-wrap gap-2">
      {all.map((one) => (
        <Link
          key={one.key}
          href={to(one.key)}
          scroll={false}
          aria-current={band === one.key ? 'true' : undefined}
          className={cn('inline-flex min-h-11 items-center gap-2 rounded-full border-2 px-4 text-sm font-semibold transition-colors', band === one.key ? 'border-[var(--domain)] bg-[var(--domain)] text-background' : 'border-border bg-background/60 hover:border-[var(--domain)]')}
        >
          {one.label}<span className="font-mono text-xs opacity-80">{one.count}</span>
        </Link>
      ))}
    </nav>
  );
}
