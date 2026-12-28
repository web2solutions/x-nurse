import type { Metadata } from 'next';
import { siteSay } from '../../lib/site-say';
import { requestLocale } from '../../lib/site-request-locale';
import { pageMeta } from '../../lib/seo';
import { LegalPage, PublishedLegalPage, publishedLegal } from '../../components/legal-page';

export async function generateMetadata(): Promise<Metadata> {
  return pageMeta('Termos de uso', '/termos');
}

/**
 * Terms of use (005/FR-015): the version published in the backoffice; the preliminary draft
 * stays as the fallback while no version is published.
 */
export default async function Page() {
  const locale = await requestLocale();

  const published = await publishedLegal('terms');
  if (published) return <PublishedLegalPage title={siteSay(locale, 'Termos de uso')} document={published} locale={locale} />;
  return (
    <LegalPage title={siteSay(locale, 'Termos de uso')} locale={locale}>
      <section>
        <h2>{siteSay(locale, '1. O que é o X-Coach')}</h2>
        <p>
          {siteSay(locale, 'O X-Coach é um serviço gratuito para organizar estoque, reconstituição, protocolos e doses\n          de peptídeos e suplementos, para você e para o seu grupo. Este site é a vitrine pública do\n          serviço: catálogo informativo, calculadoras e conteúdo de referência.')}
        </p>
      </section>
      <section>
        <h2>{siteSay(locale, '2. Conteúdo informativo, não recomendação')}</h2>
        <p>
          {siteSay(locale, 'O X-Coach organiza o registro e ajuda a ler o controle de colateral publicado.\n          Nenhuma faixa de dose descrita no catálogo é uma dose sugerida para você.')}
        </p>
      </section>
      <section>
        <h2>{siteSay(locale, '3. Calculadoras')}</h2>
        <p>
          {siteSay(locale, 'As calculadoras fazem apenas contas matemáticas a partir dos valores que você digita,\n          no seu próprio navegador. Nada do que você digita é enviado ou guardado. Confira sempre\n          os resultados antes de qualquer uso prático.')}
        </p>
      </section>
      <section>
        <h2>{siteSay(locale, '4. Uso aceitável')}</h2>
        <p>
          {siteSay(locale, 'Você se compromete a usar o serviço dentro da lei e a não tentar acessar dados de outros\n          usuários ou grupos. O catálogo não vende substâncias e não indica fornecedores.')}
        </p>
      </section>
      <section>
        <h2>{siteSay(locale, '5. Alterações destes termos')}</h2>
        <p>
          {siteSay(locale, 'Estes termos podem ser atualizados. A versão vigente é sempre a publicada nesta página,\n          com a data da última revisão indicada no topo.')}
        </p>
      </section>
    </LegalPage>
  );
}
