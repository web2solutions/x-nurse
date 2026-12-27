'use client';

import { useSyncExternalStore } from 'react';
import { useSearchParams } from 'next/navigation';
import { CopyBook, type Locale } from '@x-nurse/i18n';
import SiteLocale from '../lib/site-locale';

function useLocationSuffix(): string {
  const searchParams = useSearchParams();
  const query = searchParams.toString();
  const queryPart = query ? `?${query}` : '';
  const hash = useSyncExternalStore(
    (subscribe) => {
      window.addEventListener('hashchange', subscribe);
      return () => window.removeEventListener('hashchange', subscribe);
    },
    () => window.location.hash,
    () => '',
  );
  return `${queryPart}${hash}`;
}

/** Language selector of the public site header (032/FR-004, NFR-002). */
export function SiteLanguage({
  locale,
  internalPath,
  className,
  testId = 'language-selector',
}: {
  locale: Locale;
  internalPath: string;
  className?: string;
  testId?: string;
}) {
  const suffix = useLocationSuffix();
  const publicBase = SiteLocale.publicPath(locale, internalPath);
  return (
    <div
      role="group"
      aria-label={CopyBook.site(locale, 'Idioma')}
      data-testid={testId}
      className={className ?? 'inline-flex shrink-0 rounded-lg border border-border bg-card p-0.5'}
    >
      {(['pt', 'en'] as const).map((code) => (
        <a
          key={code}
          href={`${SiteLocale.switchPath(publicBase, code)}${suffix}`}
          hrefLang={code === 'pt' ? 'pt-BR' : 'en'}
          aria-current={locale === code ? 'page' : undefined}
          className={
            locale === code
              ? 'rounded-md bg-primary/15 px-1.5 py-1 text-xs font-semibold text-primary'
              : 'rounded-md px-1.5 py-1 text-xs font-medium text-muted hover:text-foreground'
          }
        >
          {code === 'pt' ? 'PT' : 'EN'}
        </a>
      ))}
    </div>
  );
}
