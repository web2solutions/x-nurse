import { useState } from 'react';
import { useAsk } from '../live.ts';
import { Empty, Loading } from '../parts.tsx';
import {
  Button,
} from '../kit.ts';

/** 040/FR-008: the original pg-view, in a frame that has no origin and no session of the panel. */
export default function Data() {
  const [again, setAgain] = useState(0);
  const { value: address, problem, busy } = useAsk<string>({ kind: 'data' }, again);
  return (
    <section className="data" aria-label="Dados">
      <p className="row subtle">
        <span>
          pg-view, só para ler. Contas, saúde e segredos estão fechados pelo próprio PostgreSQL.
          Para mudar conteúdo, use o backoffice.
        </span>
        <Button variant="outline" size="sm" type="button" disabled={busy} onClick={() => setAgain(again + 1)}>
          {busy ? 'Reconectando…' : 'Reconectar acesso'}
        </Button>
      </p>
      {problem ? <Empty>{problem}</Empty> : null}
      {address ? (
        <iframe
          key={address}
          title="pg-view"
          src={address}
          sandbox="allow-scripts allow-forms allow-downloads"
        />
      ) : null}
      {!address && !problem ? <Loading /> : null}
    </section>
  );
}
