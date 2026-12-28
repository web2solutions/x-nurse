import AppearanceControl from '@x-nurse/ui/appearance';
import type { Metadata } from 'next';
import localFont from 'next/font/local';
import type { ReactNode } from 'react';
import { LocaleChoice } from '@x-nurse/i18n';
import './globals.css';
import { UiLocaleProvider } from '@x-nurse/ui';
import { SiteHeader } from '../components/site-header';
import { SiteFooter } from '../components/site-footer';
import { loadFrame } from '../lib/frame';
import { SiteLocaleProvider } from '../components/site-locale-provider';
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from '../lib/seo';
import { requestLocale, requestPath } from '../lib/site-request-locale';
import { siteSay } from '../lib/site-say';

const inter = localFont({
  src: [
    { path: '../assets/fonts/inter-400.ttf', weight: '400', style: 'normal' },
    { path: '../assets/fonts/inter-600.ttf', weight: '600', style: 'normal' },
    { path: '../assets/fonts/inter-700.ttf', weight: '700', style: 'normal' },
  ],
  display: 'swap',
  variable: '--font-inter',
});

const orbitron = localFont({
  src: [
    { path: '../assets/fonts/orbitron-500.ttf', weight: '500', style: 'normal' },
    { path: '../assets/fonts/orbitron-600.ttf', weight: '600', style: 'normal' },
    { path: '../assets/fonts/orbitron-700.ttf', weight: '700', style: 'normal' },
    { path: '../assets/fonts/orbitron-800.ttf', weight: '800', style: 'normal' },
  ],
  display: 'swap',
  variable: '--font-orbitron',
});

const defaultTitle = 'X-Coach: peptídeos, SARMs, esteroides, suplementos, treino e nutrição';

// 005/FR-017, 032/FR-006: metadataBase resolves every relative canonical and sharing URL.
// Title and description follow the request language (032/FR-003).
export async function generateMetadata(): Promise<Metadata> {
  const locale = await requestLocale();
  const title = siteSay(locale, defaultTitle);
  const description = siteSay(locale, SITE_DESCRIPTION);
  return {
    metadataBase: new URL(SITE_URL),
    title: { default: title, template: '%s · x-coach' },
    description,
    openGraph: {
      title,
      description,
      url: '/',
      siteName: SITE_NAME,
      type: 'website',
    },
    twitter: { card: 'summary' },
  };
}

// Next only makes the page. `StaticPages` keeps it as a file and makes it again when the content
// changes (039/FR-001), so what Next answers is always what is published now (005/FR-002).
export const dynamic = 'force-dynamic';

export default async function RootLayout({ children }: { children: ReactNode }) {
  const [locale, path] = await Promise.all([requestLocale(), requestPath()]);
  const { catalogs, guide, news } = await loadFrame(locale);
  const appearanceBoot = `try {
  const palette = localStorage.getItem('x-coach.appearance.palette');
  const mode = localStorage.getItem('x-coach.appearance.mode');
  if (['blue', 'mint', 'violet'].includes(palette)) document.documentElement.dataset.palette = palette;
  if (['dark', 'light'].includes(mode)) document.documentElement.dataset.mode = mode;
} catch {
  // Keep the CSS defaults when storage is unavailable.
}`;
  return (
    <html lang={LocaleChoice.documentLang(locale)} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: appearanceBoot }} /></head>
      <body className={`${inter.variable} ${orbitron.variable} public-site flex min-h-dvh flex-col`}>
        <SiteLocaleProvider locale={locale}>
        <UiLocaleProvider locale={locale}>
        <a
          href="#conteudo"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-3 focus:py-2 focus:text-primary-foreground"
        >
          {siteSay(locale, 'Pular para o conteúdo')}
        </a>
        <SiteHeader
          catalogs={catalogs}
          guide={guide}
          locale={locale}
          path={path}
        />
        <div id="conteudo" className="flex flex-1 flex-col">{children}</div>
        <SiteFooter catalogs={catalogs} guide={guide} news={news} locale={locale} />
        <AppearanceControl />
        </UiLocaleProvider>
        </SiteLocaleProvider>
      </body>
    </html>
  );
}
