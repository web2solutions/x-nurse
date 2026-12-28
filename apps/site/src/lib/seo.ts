import type { Metadata } from 'next';
import { LocaleChoice } from '@x-nurse/i18n';
import SiteLocale from './site-locale';
import PublicAddress from './public-address';
import { requestLocale } from './site-request-locale';
import { siteSay } from './site-say';

/** Public site origin; absolute canonical and sharing URLs resolve against it (005/FR-017). */
export const SITE_URL = PublicAddress.required(
  'NEXT_PUBLIC_SITE_URL',
  process.env.NEXT_PUBLIC_SITE_URL,
  'http://127.0.0.1:3100',
);

export const SITE_NAME = 'x-coach';

export const SITE_DESCRIPTION = 'Catálogos abertos de compostos, calculadoras, alimentos e exercícios, e um app grátis para protocolos, estoque, treinos, refeições e progresso.';

/**
 * Every indexable page declares its canonical address, its language alternates, a title, a
 * description, and a social sharing preview (005/FR-017, 032/FR-006).
 */
export async function pageMeta(
  title: string,
  path: string,
  description?: string,
): Promise<Metadata> {
  const locale = await requestLocale();
  const text = siteSay(locale, description ?? SITE_DESCRIPTION);
  const heading = siteSay(locale, title);
  const canonical = SiteLocale.publicPath(locale, path);
  return {
    title: heading,
    description: text,
    alternates: {
      canonical,
      languages: {
        en: SiteLocale.publicPath('en', path),
        pt: SiteLocale.publicPath('pt', path),
        'x-default': SiteLocale.publicPath('en', path),
      },
    },
    openGraph: {
      title: heading,
      description: text,
      url: canonical,
      siteName: SITE_NAME,
      type: 'website',
      locale: LocaleChoice.documentLang(locale),
    },
  };
}
