import type { Metadata } from 'next';
import { CatalogPage } from '../../components/catalog-page';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Suplementos' };

export default async function Page({ searchParams }: {
  searchParams: Promise<{ q?: string; categoria?: string }>;
}) {
  const { q, categoria } = await searchParams;
  return <CatalogPage type="supplement" q={q} categoria={categoria} />;
}
