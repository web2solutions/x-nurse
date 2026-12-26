import { CopyBook, type Locale } from '@x-nurse/i18n';
import { headers } from 'next/headers';
import SiteLocale from './site-locale';

/** Locale of the current site request, from the language prefix (032/FR-004). */
export async function requestLocale(): Promise<Locale> {
  try {
    const value = (await headers()).get(SiteLocale.header);
    return value === 'en' ? 'en' : 'pt';
  } catch {
    return 'pt';
  }
}

/** Fixed site copy in the active language (032/FR-003, FR-007). */
export function siteSay(locale: Locale, source: string): string {
  return CopyBook.site(locale, source);
}
