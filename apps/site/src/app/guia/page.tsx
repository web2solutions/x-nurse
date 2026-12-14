import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowRight } from 'lucide-react';
import { PageHeader } from '@x-nurse/ui';
import { publishedArticles } from '../../lib/editorial';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Guia',
  description: 'Artigos do guia publicados pela equipe: preparo, leitura de ficha e evidência.',
};

const dateLabel = (iso: string): string => {
  const date = new Date(`${iso}T12:00:00Z`);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleDateString('pt-BR', { timeZone: 'UTC' });
};

/**
 * The published guide articles (005/FR-009, XNU-154). With nothing published the guide leaves
 * the navigation and the sitemap and its address answers not-found (005/FR-002).
 */
export default async function Page() {
  const articles = await publishedArticles();
  if (articles.length === 0) notFound();
  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-10 lg:px-8" data-design="public-guide">
      <PageHeader eyebrow="Guia" title="Artigos do guia" description="Conteúdo educativo publicado pela equipe; não substitui orientação profissional." />
      <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {articles.map((article) => (
          <li key={article.slug}>
            <Link href={`/guia/${article.slug}`} className="public-surface-hover flex h-full flex-col rounded-2xl border border-border p-5 hover:bg-elevated/40">
              <span className="text-xs text-muted">{dateLabel(article.date)}</span>
              <h2 className="public-display mt-2 text-lg font-semibold">{article.title}</h2>
              {article.summary ? <span className="mt-2 line-clamp-3 text-sm text-muted">{article.summary}</span> : null}
              <span className="mt-auto inline-flex items-center gap-1 pt-4 text-sm text-primary">Ler artigo<ArrowRight className="size-3.5" aria-hidden /></span>
            </Link>
          </li>
        ))}
      </ol>
      <p className="mt-8 text-sm text-muted">
        <Link href="/guia/reconstituicao" className="text-primary hover:underline">Guia de reconstituição passo a passo</Link>
        {' '}— a ferramenta interativa de preparo.
      </p>
    </main>
  );
}
