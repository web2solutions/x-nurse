import type { Metadata } from 'next';
import { PageHeader } from '@x-nurse/ui';
import { pageMeta } from '../../lib/seo';
import { GlossaryBrowser } from '../../components/glossary-browser';
import { publishedTerms } from '../../lib/editorial';

export async function generateMetadata(): Promise<Metadata> {
  return pageMeta('Glossário', '/glossario', 'Os termos das fichas e dos guias, explicados em linguagem simples.');
}

/** The published glossary (005/FR-010): the terms come from the editorial API, never from code. */
export default async function Page() {
  const terms = await publishedTerms();
  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-10 lg:px-8" data-design="public-glossary">
      <PageHeader eyebrow="Referência" title="Glossário" description="As palavras que aparecem nas fichas, explicadas em linguagem simples." />
      <GlossaryBrowser terms={terms} />
    </main>
  );
}
