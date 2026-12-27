'use client';

import { CopyBook, type Locale } from '@x-nurse/i18n';
import SiteLocale from '../lib/site-locale';

/** Language selector of the public site header (032/FR-004, NFR-002). */
export function SiteLanguage({
  locale,
  internalPath,
}: {
  locale: Locale;
  internalPath: string;
}) {
  const publicPath = SiteLocale.publicPath(locale, internalPath);
  return (
    <div
      role="group"
      aria-label={CopyBook.site(locale, 'Idioma')}
      data-testid="language-selector"
      className="inline-flex rounded-lg border border-border bg-card p-0.5"
    >
      {(['pt', 'en'] as const).map((code) => (
        <a
          key={code}
          href={SiteLocale.switchPath(publicPath, code)}
          hrefLang={code === 'pt' ? 'pt-BR' : 'en'}
          aria-current={locale === code ? 'page' : undefined}
          className={
            locale === code
              ? 'rounded-md bg-primary/15 px-2 py-1 text-xs font-semibold text-primary'
              : 'rounded-md px-2 py-1 text-xs font-medium text-muted hover:text-foreground'
          }
        >
          {code === 'pt' ? 'PT' : 'EN'}
        </a>
      ))}
    </div>
  );
}
