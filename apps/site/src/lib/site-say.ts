import { CopyBook, LocaleChoice, type Locale } from '@x-nurse/i18n';

/** Fixed site copy in the active language (032/FR-003, FR-007). Safe in Client Components. */
export function siteSay(locale: Locale, source: string): string {
  return CopyBook.site(locale, source);
}

/** Numbers on the public site follow the page language (032/FR-003). */
export function siteNumber(locale: Locale, value: number, digits?: number): string {
  return value.toLocaleString(
    LocaleChoice.intl(locale),
    digits === undefined ? undefined : { maximumFractionDigits: digits },
  );
}

/** Dates on the public site follow the page language (032/FR-003). */
export function siteDate(
  locale: Locale,
  value: Date,
  options?: Intl.DateTimeFormatOptions,
): string {
  return value.toLocaleDateString(LocaleChoice.intl(locale), options);
}

/** Lowercase display copy in the page language (032/FR-003). */
export function siteLower(locale: Locale, value: string): string {
  return value.toLocaleLowerCase(LocaleChoice.intl(locale));
}

/** Uppercase display copy in the page language (032/FR-003). */
export function siteUpper(locale: Locale, value: string): string {
  return value.toLocaleUpperCase(LocaleChoice.intl(locale));
}
