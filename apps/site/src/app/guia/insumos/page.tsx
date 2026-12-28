import { permanentRedirect } from 'next/navigation';
import { requestLocale } from '../../../lib/site-request-locale';
import SiteLocale from '../../../lib/site-locale';

export default async function Page() {
  permanentRedirect(SiteLocale.publicPath(await requestLocale(), '/guia/controle-de-danos'));
}
