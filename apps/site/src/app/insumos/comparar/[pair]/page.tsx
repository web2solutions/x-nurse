import { permanentRedirect } from 'next/navigation';
import { requestLocale } from '../../../../lib/site-request-locale';
import SiteLocale from '../../../../lib/site-locale';

export default async function Page({ params }: { params: Promise<{ pair: string }> }) {
  const locale = await requestLocale();
  permanentRedirect(SiteLocale.publicPath(locale, `/controle-de-danos/comparar/${(await params).pair}`));
}
