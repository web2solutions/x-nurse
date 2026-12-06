import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';
import { SiteHeader } from '../components/site-header';
import { SiteFooter } from '../components/site-footer';

export const metadata: Metadata = {
  title: { default: 'x-nurse — peptídeos, suplementos e doses organizados', template: '%s · x-nurse' },
  description: 'Catálogo informativo de peptídeos e suplementos, calculadoras de reconstituição e um app gratuito para organizar estoque, protocolos e doses.',
  alternates: { languages: { 'pt-BR': '/', en: '/en' } },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR">
      <body className="min-h-dvh">
        <a href="#conteudo" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-3 focus:py-2 focus:text-primary-foreground">Pular para o conteúdo</a>
        <SiteHeader />
        <div id="conteudo">{children}</div>
        <SiteFooter />
      </body>
    </html>
  );
}
