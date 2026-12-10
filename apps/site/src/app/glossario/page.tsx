import type { Metadata } from 'next';
import { PageHeader } from '@x-nurse/ui';
import { GlossaryBrowser } from '../../components/glossary-browser';

export const metadata: Metadata = {
  title: 'Glossário',
  description: 'Termos de química, preparo, aplicação, farmacologia e evidência explicados em linguagem simples.',
};

export default function Page() {
  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-10 lg:px-8" data-design="public-glossary">
      <PageHeader eyebrow="Referência" title="Glossário" description="As palavras que aparecem nas fichas, explicadas em linguagem simples." />
      <GlossaryBrowser />
    </main>
  );
}
