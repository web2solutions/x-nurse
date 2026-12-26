import type { Metadata } from 'next';
import { pageMeta } from '../../lib/seo';
import { SearchScreen } from '../../components/search-screen';
import { loadSearchRecords } from '../../lib/search-data';
import { searchKind } from '../../lib/search';

export async function generateMetadata(): Promise<Metadata> {
  return pageMeta('Busca', '/busca', 'Busca por nome, sinônimo, número CAS, categoria e trecho das fichas publicadas.');
}

export default async function Page({ searchParams }: {
  searchParams: Promise<{ q?: string | string[]; tipo?: string | string[] }>;
}) {
  const params = await searchParams;
  const raw = Array.isArray(params.q) ? params.q[0] : params.q;
  const tipo = Array.isArray(params.tipo) ? params.tipo[0] : params.tipo;
  const records = await loadSearchRecords();
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-10 lg:px-8">
      <SearchScreen
        records={records}
        initialQuery={(raw ?? '').slice(0, 120)}
        initialKind={searchKind(tipo)}
      />
    </main>
  );
}
