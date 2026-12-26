import { CopyBook, type Locale } from '@x-nurse/i18n';

/** Fixed site copy in the active language (032/FR-003, FR-007). Safe in Client Components. */
export function siteSay(locale: Locale, source: string): string {
  return CopyBook.site(locale, source);
}
