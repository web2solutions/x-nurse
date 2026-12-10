import type { Metadata } from 'next';
import { CatalogPage } from '../../components/catalog-page';
import type { CatalogParams } from '../../lib/catalog-query';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Peptídeos' };

export default async function Page({ searchParams }: {
  searchParams: Promise<CatalogParams>;
}) {
  return <CatalogPage type="peptide" params={await searchParams} />;
}
