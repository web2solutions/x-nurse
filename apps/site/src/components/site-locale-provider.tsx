'use client';

import { createContext, useContext, type ReactNode } from 'react';
import type { Locale } from '@x-nurse/i18n';
import { siteDate, siteNumber, siteSay } from '../lib/site-say';

const SiteLocaleContext = createContext<Locale>('en');

/** Locale of the current site page, for Client Components (032/FR-003, FR-004). */
export function SiteLocaleProvider({
  locale,
  children,
}: {
  locale: Locale;
  children: ReactNode;
}) {
  return <SiteLocaleContext.Provider value={locale}>{children}</SiteLocaleContext.Provider>;
}

export function useSiteLocale(): Locale {
  return useContext(SiteLocaleContext);
}

/** Fixed site copy in the locale of the current page (032/FR-003, FR-007). */
export function useSiteSay(): (source: string) => string {
  const locale = useSiteLocale();
  return (source: string) => siteSay(locale, source);
}

/** Numbers of the current site page in the page language (032/FR-003). */
export function useSiteNumber(): (value: number, digits?: number) => string {
  const locale = useSiteLocale();
  return (value: number, digits?: number) => siteNumber(locale, value, digits);
}

/** Dates of the current site page in the page language (032/FR-003). */
export function useSiteDate(): (value: Date, options?: Intl.DateTimeFormatOptions) => string {
  const locale = useSiteLocale();
  return (value: Date, options?: Intl.DateTimeFormatOptions) => siteDate(locale, value, options);
}
