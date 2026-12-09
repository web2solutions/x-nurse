import type { Metadata } from 'next';
import { LegalPage } from '../../components/legal-page';

export const metadata: Metadata = { title: 'Privacidade' };

/** Privacy policy (005/FR-015 and FR-024). Preliminary draft pending the backoffice version. */
export default function Page() {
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
          Ao criar uma conta no app, você registra estoque, protocolos, doses e, se quiser, dados de
          saúde como peso e exames. Esses dados ficam cifrados por grupo: nem a equipe do x-nurse
          consegue lê-los sem um motivo registrado.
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
          Você pode exportar ou apagar os dados da sua conta a qualquer momento pelo app. Ao apagar
          a conta, os dados do seu grupo são removidos conforme as regras de retenção do serviço.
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
