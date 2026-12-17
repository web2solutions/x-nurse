import type { Metadata } from 'next';
import { pageMeta } from '../../lib/seo';
import { LegalPage, PublishedLegalPage, publishedLegal } from '../../components/legal-page';

export const metadata: Metadata = pageMeta('Termos de uso', '/termos');

/**
 * Terms of use (005/FR-015): the version published in the backoffice; the preliminary draft
 * stays as the fallback while no version is published.
 */
export default async function Page() {
  const published = await publishedLegal('terms');
  if (published) return <PublishedLegalPage title="Termos de uso" document={published} />;
  return (
    <LegalPage title="Termos de uso">
      <section>
        <h2>1. O que é o X-Coach</h2>
        <p>
          O X-Coach é um serviço gratuito para organizar estoque, reconstituição, protocolos e doses
          de peptídeos e suplementos, para você e para o seu grupo. Este site é a vitrine pública do
          serviço: catálogo informativo, calculadoras e conteúdo de referência.
        </p>
      </section>
      <section>
        <h2>2. Conteúdo informativo, não recomendação</h2>
        <p>
          Todo o conteúdo do site — descrições, faixas de dose, meia-vida, reconstituição e
          resultados de calculadoras — é apenas informativo. O X-Coach não prescreve, não recomenda
          o uso de nenhuma substância e não substitui a orientação de um profissional de saúde.
          Nenhuma faixa de dose descrita no catálogo é uma dose sugerida para você.
        </p>
      </section>
      <section>
        <h2>3. Calculadoras</h2>
        <p>
          As calculadoras fazem apenas contas matemáticas a partir dos valores que você digita,
          no seu próprio navegador. Nada do que você digita é enviado ou guardado. Confira sempre
          os resultados antes de qualquer uso prático.
        </p>
      </section>
      <section>
        <h2>4. Uso aceitável</h2>
        <p>
          Você se compromete a usar o serviço dentro da lei e a não tentar acessar dados de outros
          usuários ou grupos. O catálogo não vende substâncias e não indica fornecedores.
        </p>
      </section>
      <section>
        <h2>5. Alterações destes termos</h2>
        <p>
          Estes termos podem ser atualizados. A versão vigente é sempre a publicada nesta página,
          com a data da última revisão indicada no topo.
        </p>
      </section>
    </LegalPage>
  );
}
