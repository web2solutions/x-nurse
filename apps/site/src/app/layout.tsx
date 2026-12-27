import AppearanceControl from '@x-nurse/ui/appearance';
import type { Metadata } from 'next';
import localFont from 'next/font/local';
import type { ReactNode } from 'react';
import './globals.css';
import { SiteHeader } from '../components/site-header';
import { SiteFooter } from '../components/site-footer';
import { loadFrame } from '../lib/frame';
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from '../lib/seo';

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

// 005/FR-017: metadataBase resolves every relative canonical and sharing URL to the site origin.
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: defaultTitle, template: '%s · x-coach' },
  description: SITE_DESCRIPTION,
  openGraph: {
    title: defaultTitle,
    description: SITE_DESCRIPTION,
    url: '/',
    siteName: SITE_NAME,
    type: 'website',
  },
  twitter: { card: 'summary' },
};

// Next only makes the page. `StaticPages` keeps it as a file and makes it again when the content
// changes (039/FR-001), so what Next answers is always what is published now (005/FR-002).
export const dynamic = 'force-dynamic';

export default async function RootLayout({ children }: { children: ReactNode }) {
  const { catalogs, guide, news } = await loadFrame();
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <head><script>{`try {
  const palette = localStorage.getItem('x-coach.appearance.palette');
  const mode = localStorage.getItem('x-coach.appearance.mode');
  if (['blue', 'mint', 'violet'].includes(palette)) document.documentElement.dataset.palette = palette;
  if (['dark', 'light'].includes(mode)) document.documentElement.dataset.mode = mode;
} catch {
  // Keep the CSS defaults when storage is unavailable.
}`}</script></head>
      <body className={`${inter.variable} ${orbitron.variable} public-site flex min-h-dvh flex-col`}>
        <a href="#conteudo" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-3 focus:py-2 focus:text-primary-foreground">Pular para o conteúdo</a>
        <SiteHeader catalogs={catalogs} guide={guide} />
        <div id="conteudo" className="flex flex-1 flex-col">{children}</div>
        <SiteFooter catalogs={catalogs} guide={guide} news={news} />
        <AppearanceControl />
      </body>
    </html>
  );
}
