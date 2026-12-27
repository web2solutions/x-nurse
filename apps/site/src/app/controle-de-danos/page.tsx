import type { Metadata } from 'next';
import { pageMeta } from '../../lib/seo';
import { CatalogPage } from '../../components/catalog-page';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = pageMeta('Controle de danos', '/controle-de-danos');

export default function Page() {
  return <CatalogPage type="supply" />;
}
