import type { Metadata } from 'next';
import { requestLocale } from '../../lib/site-request-locale';
import { siteSay } from '../../lib/site-say';
import { pageMeta } from '../../lib/seo';
import { CatalogPage } from '../../components/catalog-page';

export const dynamic = 'force-dynamic';
export async function generateMetadata(): Promise<Metadata> {
  const locale = await requestLocale();

  return pageMeta(siteSay(locale, 'Peptídeos'), '/peptideos');
}

export default function Page() {
  return <CatalogPage type="peptide" />;
}
