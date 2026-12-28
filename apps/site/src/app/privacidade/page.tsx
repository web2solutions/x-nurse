import type { Metadata } from 'next';
import { siteSay } from '../../lib/site-say';
import { requestLocale } from '../../lib/site-request-locale';
import { pageMeta } from '../../lib/seo';
import { LegalPage, PublishedLegalPage, publishedLegal } from '../../components/legal-page';

export async function generateMetadata(): Promise<Metadata> {
  return pageMeta('Privacidade', '/privacidade');
}

/**
 * Privacy policy (005/FR-015 and FR-024): the version published in the backoffice; the
 * preliminary draft stays as the fallback while no version is published.
 */
export default async function Page() {
  const locale = await requestLocale();

  const published = await publishedLegal('privacy');
  if (published) return <PublishedLegalPage title={siteSay(locale, 'Política de privacidade')} document={published} locale={locale} />;
  return (
    <LegalPage title={siteSay(locale, 'Política de privacidade')} locale={locale}>
      <section>
        <h2>{siteSay(locale, '1. Este site não guarda nada sobre você')}</h2>
        <p>
          {siteSay(locale, 'A navegação pública — catálogo, páginas de produto e calculadoras — não usa cookies e não\n          grava nada no seu aparelho. As calculadoras rodam no seu navegador e os valores digitados\n          nunca saem dele.')}
        </p>
      </section>
      <section>
        <h2>{siteSay(locale, '2. Dados da sua conta no app')}</h2>
        <p>
          {siteSay(locale, 'Ao criar uma conta no app, você registra estoque, protocolos e doses, e pode registrar\n          peso e exames. Um grupo não lê o registro de outro. Notas de dose e de progresso, valores\n          de exame e arquivos ficam cifrados. Um operador abre um campo cifrado só com um motivo\n          registrado e por um tempo limitado.')}
        </p>
      </section>
      <section>
        <h2>{siteSay(locale, '3. O que nunca fazemos')}</h2>
        <p>
          {siteSay(locale, 'Não vendemos dados, não usamos rastreadores de publicidade e não compartilhamos seus\n          dados de saúde com terceiros. Medições de audiência, quando existirem, são apenas\n          contagens agregadas, sem cookies e sem identificadores.')}
        </p>
      </section>
      <section>
        <h2>{siteSay(locale, '4. Seus direitos')}</h2>
        <p>
          {siteSay(locale, 'Esta versão não tem, no app, uma tela para exportar todos os dados da conta nem para\n          apagá-la por conta própria. A remoção de uma conta começa no suporte, segue com uma\n          confirmação por e-mail e termina quando o suporte conclui o pedido.')}
        </p>
      </section>
      <section>
        <h2>{siteSay(locale, '5. Alterações desta política')}</h2>
        <p>
          {siteSay(locale, 'Esta política pode ser atualizada. A versão vigente é sempre a publicada nesta página,\n          com a data da última revisão indicada no topo.')}
        </p>
      </section>
    </LegalPage>
  );
}
