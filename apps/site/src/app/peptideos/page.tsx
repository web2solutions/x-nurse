import type { Metadata } from 'next';
import { CatalogPage } from '../../components/catalog-page';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Peptídeos' };

export default async function Page({ searchParams }: {
  searchParams: Promise<{ q?: string; categoria?: string }>;
}) {
  const { q, categoria } = await searchParams;
  return <CatalogPage type="peptide" q={q} categoria={categoria} />;
}
