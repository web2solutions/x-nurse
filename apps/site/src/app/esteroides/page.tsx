import type { Metadata } from 'next';
import { pageMeta } from '../../lib/seo';
import { CatalogPage } from '../../components/catalog-page';

export const dynamic = 'force-dynamic';
export async function generateMetadata(): Promise<Metadata> {
  return pageMeta('Esteroides', '/esteroides');
}

export default function Page() {
  return <CatalogPage type="steroid" />;
}
