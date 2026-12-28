import type { Metadata } from 'next';
import { siteSay } from '../../lib/site-say';
import { pageMeta } from '../../lib/seo';
import { SearchScreen } from '../../components/search-screen';
import { requestLocale } from '../../lib/site-request-locale';

export async function generateMetadata(): Promise<Metadata> {
  const locale = await requestLocale();

  return pageMeta('Busca', '/busca', siteSay(locale, 'Busca por nome, sinônimo, número CAS, categoria e trecho das fichas publicadas.'));
}

export default async function Page() {
  const locale = await requestLocale();
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-10 lg:px-8">
      <SearchScreen locale={locale} />
    </main>
  );
}
