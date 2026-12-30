import { useState } from 'react';
import { DatabaseZap, PlugZap } from 'lucide-react';
import { useAsk } from '../live.ts';
import { Button } from '../kit.ts';
import { Help, Nothing, Waiting } from '../shell/shells.tsx';

/** 040/FR-008: the original pg-view, in a frame that has no origin and no session of the panel. */
export default function Data() {
  const [again, setAgain] = useState(0);
  const { value: address, problem, busy } = useAsk<string>({ kind: 'data' }, again);
  return (
    <section className="flex min-h-[calc(100dvh-48px)] flex-1 flex-col lg:min-h-0" aria-label="Dados">
      <div className="flex min-h-11 shrink-0 flex-wrap items-center gap-2 border-b px-4 py-1.5">
        <p className="text-[13px] text-muted-foreground">Só para ler. Para mudar conteúdo, use o backoffice.</p>
        <Help label="O que esta tela abre">O pg-view lê o banco do produto. O próprio PostgreSQL fecha as contas, os dados de saúde e os segredos.</Help>
        <Button variant="outline" size="sm" type="button" className="ml-auto" disabled={busy} onClick={() => setAgain(again + 1)}>
          <PlugZap aria-hidden="true" />{busy ? 'Reconectando…' : 'Reconectar acesso'}
        </Button>
      </div>
      {problem ? <Nothing icon={<DatabaseZap />} title="O pg-view não abriu">{problem}</Nothing> : null}
      {address ? <iframe key={address} title="pg-view" src={address} className="w-full flex-1 border-0 bg-card" sandbox="allow-scripts allow-forms allow-downloads" /> : null}
      {!address && !problem ? <div className="p-4"><Waiting rows={8} /></div> : null}
    </section>
  );
}
