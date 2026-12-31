import type { Metadata } from 'next';
import { ComparePage } from '../../../components/compare-page';
import { pageMeta } from '../../../lib/seo';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  // One file for every pair: a search engine has no page of its own to index (005/FR-007).
  return { ...await pageMeta('Comparar produtos', '/controle-de-danos/comparar'), robots: { index: false, follow: true } };
}

export default function Page() {
  return <ComparePage base="/controle-de-danos" />;
}
