import type { Metadata } from 'next';
import { pageMeta } from '../../lib/seo';
import { CatalogPage } from '../../components/catalog-page';
import type { CatalogParams } from '../../lib/catalog-query';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = pageMeta('Controle de danos', '/controle-de-danos');

export default async function Page({ searchParams }: {
  searchParams: Promise<CatalogParams>;
}) {
  return <CatalogPage type="supply" params={await searchParams} />;
}
