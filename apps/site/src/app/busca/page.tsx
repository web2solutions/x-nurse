import type { Metadata } from 'next';
import { siteSay } from '../../lib/site-say';
import { pageMeta } from '../../lib/seo';
import { SearchScreen } from '../../components/search-screen';
import { loadSearchRecords } from '../../lib/search-data';
import { searchKind } from '../../lib/search';
import { requestLocale } from '../../lib/site-request-locale';

export async function generateMetadata(): Promise<Metadata> {
  const locale = await requestLocale();

  return pageMeta('Busca', '/busca', siteSay(locale, 'Busca por nome, sinônimo, número CAS, categoria e trecho das fichas publicadas.'));
}

export default async function Page({ searchParams }: {
  searchParams: Promise<{ q?: string | string[]; tipo?: string | string[] }>;
}) {
  const params = await searchParams;
  const raw = Array.isArray(params.q) ? params.q[0] : params.q;
  const tipo = Array.isArray(params.tipo) ? params.tipo[0] : params.tipo;
  const [records, locale] = await Promise.all([loadSearchRecords(), requestLocale()]);
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-10 lg:px-8">
      <SearchScreen
        records={records}
        initialQuery={(raw ?? '').slice(0, 120)}
        initialKind={searchKind(tipo)}
        locale={locale}
      />
    </main>
  );
}
