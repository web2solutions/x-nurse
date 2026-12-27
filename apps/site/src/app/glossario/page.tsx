import type { Metadata } from 'next';
import { PageHeader } from '@x-nurse/ui';
import { siteSay } from '../../lib/site-say';
import { requestLocale } from '../../lib/site-request-locale';
import { pageMeta } from '../../lib/seo';
import { GlossaryBrowser } from '../../components/glossary-browser';
import { publishedTerms } from '../../lib/editorial';

export async function generateMetadata(): Promise<Metadata> {
  const locale = await requestLocale();

  return pageMeta(siteSay(locale, 'Glossário'), '/glossario', 'Os termos das fichas e dos guias, explicados em linguagem simples.');
}

/** The published glossary (005/FR-010): the terms come from the editorial API, never from code. */
export default async function Page() {
  const locale = await requestLocale();

  const terms = await publishedTerms();
  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-10 lg:px-8" data-design="public-glossary">
      <PageHeader eyebrow={siteSay(locale, 'Referência')} title={siteSay(locale, 'Glossário')} description={siteSay(locale, 'As palavras que aparecem nas fichas, explicadas em linguagem simples.')} />
      <GlossaryBrowser terms={terms} />
    </main>
  );
}
