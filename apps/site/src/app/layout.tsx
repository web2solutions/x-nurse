import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';
import { SiteHeader } from '../components/site-header';
import { SiteFooter } from '../components/site-footer';
import { publishedSections } from '../lib/catalog';

export const metadata: Metadata = {
  title: { default: 'x-nurse — peptídeos, suplementos e doses organizados', template: '%s · x-nurse' },
  description: 'Catálogo informativo de peptídeos e suplementos, calculadoras de reconstituição e um app gratuito para organizar estoque, protocolos e doses.',
};

// The navigation depends on what is published right now (005/FR-002), so no page is cached.
export const dynamic = 'force-dynamic';

export default async function RootLayout({ children }: { children: ReactNode }) {
  const catalogs = (await publishedSections()).map(({ href, label }) => ({ href, label }));
  return (
    <html lang="pt-BR">
      <body className="public-site flex min-h-dvh flex-col">
        <a href="#conteudo" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-3 focus:py-2 focus:text-primary-foreground">Pular para o conteúdo</a>
        <SiteHeader catalogs={catalogs} />
        <div id="conteudo" className="flex flex-1 flex-col">{children}</div>
        <SiteFooter catalogs={catalogs} />
      </body>
    </html>
  );
}
