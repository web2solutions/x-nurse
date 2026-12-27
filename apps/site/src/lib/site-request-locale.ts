import 'server-only';
import type { Locale } from '@x-nurse/i18n';
import { headers } from 'next/headers';
import SiteLocale from './site-locale';

/** Locale of the current site request, from the language prefix (032/FR-004). */
export async function requestLocale(): Promise<Locale> {
  try {
    const value = (await headers()).get(SiteLocale.header);
    return value === 'pt' ? 'pt' : 'en';
  } catch {
    return 'en';
  }
}

/** Public path of the current site request, before the locale rewrite (032/FR-004). */
export async function requestPath(): Promise<string> {
  try {
    return (await headers()).get('x-site-path') ?? '/';
  } catch {
    return '/';
  }
}
