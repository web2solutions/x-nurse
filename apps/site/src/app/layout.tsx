import type { Metadata } from 'next';
import localFont from 'next/font/local';
import type { ReactNode } from 'react';
import './globals.css';
import { SiteHeader } from '../components/site-header';
import { SiteFooter } from '../components/site-footer';
import { catalogsFromRecords } from '../lib/search';
import { loadSearchRecords } from '../lib/search-data';
import { publishedArticles, publishedNews } from '../lib/editorial';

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

export const metadata: Metadata = {
  title: { default: 'X-Coach: peptídeos, SARMs, esteroides, suplementos, treino e nutrição', template: '%s · x-coach' },
  description: 'Catálogos abertos de compostos, calculadoras, alimentos e exercícios, e um app grátis para protocolos, estoque, treinos, refeições e progresso. Em português.',
};

// The navigation depends on what is published right now (005/FR-002), so no page is cached.
export const dynamic = 'force-dynamic';

export default async function RootLayout({ children }: { children: ReactNode }) {
  const records = await loadSearchRecords();
  const catalogs = catalogsFromRecords(records);
  // 005/FR-002: the guide and the news join the navigation only with a published item.
  const [articles, news] = await Promise.all([publishedArticles(), publishedNews()]);
  return (
    <html lang="pt-BR">
      <body className={`${inter.variable} ${orbitron.variable} public-site flex min-h-dvh flex-col`}>
        <a href="#conteudo" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-3 focus:py-2 focus:text-primary-foreground">Pular para o conteúdo</a>
        <SiteHeader catalogs={catalogs} records={records} guide={articles.length > 0} />
        <div id="conteudo" className="flex flex-1 flex-col">{children}</div>
        <SiteFooter catalogs={catalogs} guide={articles.length > 0} news={news.length > 0} />
      </body>
    </html>
  );
}
