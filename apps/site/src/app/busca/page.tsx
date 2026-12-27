import type { Metadata } from 'next';
import { pageMeta } from '../../lib/seo';
import { SearchScreen } from '../../components/search-screen';

export const metadata: Metadata = pageMeta('Busca', '/busca', 'Busca por nome, sinônimo, número CAS, categoria e trecho das fichas publicadas.');

export default function Page() {
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-10 lg:px-8">
      <SearchScreen />
    </main>
  );
}
