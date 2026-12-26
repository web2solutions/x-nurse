import type { Metadata } from 'next';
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
  const published = await publishedLegal('privacy');
  if (published) return <PublishedLegalPage title="Política de privacidade" document={published} />;
  return (
    <LegalPage title="Política de privacidade">
      <section>
        <h2>1. Este site não guarda nada sobre você</h2>
        <p>
          A navegação pública — catálogo, páginas de produto e calculadoras — não usa cookies e não
          grava nada no seu aparelho. As calculadoras rodam no seu navegador e os valores digitados
          nunca saem dele.
        </p>
      </section>
      <section>
        <h2>2. Dados da sua conta no app</h2>
        <p>
          Ao criar uma conta no app, você registra estoque, protocolos e doses, e pode registrar
          peso e exames. Um grupo não lê o registro de outro. Notas de dose e de progresso, valores
          de exame e arquivos ficam cifrados. Um operador abre um campo cifrado só com um motivo
          registrado e por um tempo limitado.
        </p>
      </section>
      <section>
        <h2>3. O que nunca fazemos</h2>
        <p>
          Não vendemos dados, não usamos rastreadores de publicidade e não compartilhamos seus
          dados de saúde com terceiros. Medições de audiência, quando existirem, são apenas
          contagens agregadas, sem cookies e sem identificadores.
        </p>
      </section>
      <section>
        <h2>4. Seus direitos</h2>
        <p>
          Esta versão não tem, no app, uma tela para exportar todos os dados da conta nem para
          apagá-la por conta própria. A remoção de uma conta começa no suporte, segue com uma
          confirmação por e-mail e termina quando o suporte conclui o pedido.
        </p>
      </section>
      <section>
        <h2>5. Alterações desta política</h2>
        <p>
          Esta política pode ser atualizada. A versão vigente é sempre a publicada nesta página,
          com a data da última revisão indicada no topo.
        </p>
      </section>
    </LegalPage>
  );
}
