'use client';

import { CopyBook, type Locale } from '@x-nurse/i18n';
import { createContext, useContext, type ReactNode } from 'react';
import InterfaceCopy from './interface-copy';

const UiLocaleContext = createContext<Locale | null>(null);

/** Document language of the current screen, for shared widgets (032/FR-003). */
export function documentLocale(): Locale {
  return InterfaceCopy.document();
}

/** Locale of the surrounding app, for Client Components that render on the server. */
export function UiLocaleProvider({
  locale,
  children,
}: {
  locale: Locale;
  children: ReactNode;
}) {
  return <UiLocaleContext.Provider value={locale}>{children}</UiLocaleContext.Provider>;
}

export function useUiLocale(): Locale {
  return useContext(UiLocaleContext) ?? documentLocale();
}

/** Fixed widget copy in the active language (032/FR-003, FR-007). */
export function useUiSay(): (source: string) => string {
  const locale = useUiLocale();
  return (source: string) => CopyBook.say(locale, source);
}

/** Numbers of a shared widget in the active language (032/FR-003). */
export function useUiNumber(): (value: number, digits?: number) => string {
  const locale = useUiLocale();
  const tag = locale === 'en' ? 'en-GB' : 'pt-BR';
  return (value: number, digits = 2) => Number(value.toFixed(digits)).toLocaleString(tag);
}

/** Dates of a shared widget in the active language (032/FR-003). */
export function useUiDate(): (value: Date, options?: Intl.DateTimeFormatOptions) => string {
  const locale = useUiLocale();
  const tag = locale === 'en' ? 'en-GB' : 'pt-BR';
  return (value: Date, options?: Intl.DateTimeFormatOptions) => value.toLocaleDateString(tag, options);
}
