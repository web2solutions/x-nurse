import { useState, type FormEvent, type ReactNode } from 'react';
import {
  FileText, Inbox, Plus, RotateCw, Trash2,
} from 'lucide-react';
import { cn } from 'cn';
import type { MailServer } from '../../../mail-admin.ts';
import {
  Button, Input, Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '../../kit.ts';
import {
  live, useAsk, useLive, useNow,
} from '../../live.ts';
import { hrefOf } from '../../shell/route.ts';
import { Nothing, Panel, Waiting } from '../../shell/shells.tsx';
import {
  bytes, lasting, many, moment, whole,
} from '../../words.ts';
import { sizeOf } from './shared.ts';

type Told = { ok: boolean; message: string } | null;

/** The state of the mail program, and what one press asks of it. */
function useServer() {
  const [again, setAgain] = useState(0);
  const [told, setTold] = useState<Told>(null);
  const asked = useAsk<MailServer>({ kind: 'mail-server' }, again);
  const reload = () => setAgain((n) => n + 1);
  const act = (what: string, more: Readonly<Record<string, string>> = {}) => live.act('mail-admin', { what, ...more })
    .then((reply) => {
      setTold(reply.message ? reply : null);
      reload();
      return reply;
    });
  return {
    ...asked, told, act, reload,
  };
}

const Say = ({ told }: { told: Told }) => (
  <p role="status" className={cn('text-[13px]', told && !told.ok ? 'text-bad' : 'text-muted-foreground')}>{told?.message}</p>
);
const shell = 'grid min-h-0 flex-1 content-start gap-3 overflow-auto p-3 sm:p-4';

export function MailAccounts(): ReactNode {
  const {
    value, problem, told, act,
  } = useServer();
  const [name, setName] = useState('');
  const [leaving, setLeaving] = useState('');
  if (problem) return <Nothing title={problem} />;
  if (!value) return <div className="p-4"><Waiting /></div>;
  const add = (event: FormEvent) => {
    event.preventDefault();
    act('add', { name: name.trim().toLowerCase() }).then((reply) => { if (reply.ok) setName(''); });
  };
  return (
    <div className={shell}>
      <Panel title="Nova conta">
        <form onSubmit={add} className="flex flex-wrap items-center gap-2">
          <Input aria-label="Nome da conta" value={name} onChange={({ target }) => setName(target.value)} placeholder="suporte" className="h-9 w-48" />
          <span className="text-sm text-muted-foreground">@x-coach.app</span>
          <Button type="submit" size="sm" disabled={name.trim() === ''}><Plus aria-hidden="true" />Criar conta</Button>
          <Say told={told} />
        </form>
      </Panel>
      <Panel title="Contas" note={whole(value.accounts.length)} flush>
        <Table>
          <TableHeader>
            <TableRow><TableHead>Endereço</TableHead><TableHead>Mensagens</TableHead><TableHead>Tamanho</TableHead><TableHead><span className="sr-only">Ações</span></TableHead></TableRow>
          </TableHeader>
          <TableBody>
            {value.accounts.map((each) => {
              const local = each.address.split('@')[0]!;
              return (
                <TableRow key={each.address}>
                  <TableCell><a href={hrefOf('email', { conta: each.address })}>{each.address}</a></TableCell>
                  <TableCell>{whole(each.messages)}</TableCell>
                  <TableCell>{each.messages ? sizeOf(each.bytes) : '—'}</TableCell>
                  <TableCell className="text-right">
                    {each.kept ? <span className="text-xs text-muted-foreground">Obrigatória</span> : null}
                    {!each.kept && leaving !== local ? <Button type="button" variant="ghost" size="sm" onClick={() => setLeaving(local)}><Trash2 aria-hidden="true" />Remover</Button> : null}
                    {!each.kept && leaving === local ? (
                      <span className="inline-flex flex-wrap items-center justify-end gap-2">
                        <span className="text-xs">Para de receber. O e-mail fica guardado.</span>
                        <Button type="button" variant="destructive" size="sm" onClick={() => act('remove', { name: local }).then(() => setLeaving(''))}>Remover {local}</Button>
                        <Button type="button" variant="ghost" size="sm" onClick={() => setLeaving('')}>Cancelar</Button>
                      </span>
                    ) : null}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </Panel>
    </div>
  );
}

/** 048/FR-020: the process that receives, read every few seconds. */
function ReceiverPanel() {
  const { mail } = useLive('mail');
  const now = useNow();
  const receiver = mail?.receiver;
  if (!receiver) return <Panel title="Recebimento"><Waiting /></Panel>;
  const [words, color] = (!receiver.listening && ['Ninguém escuta na porta 25.', 'bg-bad'])
    || (!receiver.answers && ['Escuta na porta 25, mas não responde.', 'bg-bad'])
    || (!receiver.open && ['Responde, mas só dentro do servidor: e-mail de fora não chega.', 'bg-warn'])
    || ['Escutando na porta 25 e respondendo.', 'bg-good'];
  return (
    <Panel title="Recebimento" note={many(receiver.connections, 'conexão agora', 'conexões agora')}>
      <p className="flex items-center gap-2 text-sm"><span aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', color)} />{words}</p>
      <p className="mt-1 text-xs text-muted-foreground">{receiver.last ? `Última mensagem recebida há ${lasting(now - receiver.last)}.` : 'Nenhuma mensagem recebida ainda.'}</p>
      {receiver.processes.length > 0 ? (
        <Table className="mt-3">
          <TableHeader>
            <TableRow>
              <TableHead>Processo</TableHead>
              <TableHead>PID</TableHead>
              <TableHead>Memória</TableHead>
              <TableHead>No ar há</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {receiver.processes.map((each) => (
              <TableRow key={each.pid}>
                <TableCell>{each.name}</TableCell>
                <TableCell>{each.pid}</TableCell>
                <TableCell>{bytes(each.bytes)}</TableCell>
                <TableCell>{lasting(each.seconds * 1000)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : null}
    </Panel>
  );
}

export function MailServerPane(): ReactNode {
  const {
    value, problem, told, act, reload,
  } = useServer();
  if (problem) return <Nothing title={problem} />;
  if (!value) return <div className="p-4"><Waiting /></div>;
  return (
    <div className={shell}>
      <Panel
        title="Programa de e-mail"
        note={value.running ? 'Rodando' : 'Parado'}
        tools={(
          <>
            <Button type="button" variant="outline" size="sm" onClick={reload}><RotateCw aria-hidden="true" />Atualizar</Button>
            <Button type="button" variant="outline" size="sm" onClick={() => live.act('restart-mail').then(reload)}><RotateCw aria-hidden="true" />Reiniciar</Button>
            <Button asChild variant="outline" size="sm"><a href={hrefOf('logs', { aba: 'linhas', de: 'mail' })}><FileText aria-hidden="true" />Ver log</a></Button>
          </>
        )}
      >
        <p className="flex items-center gap-2 text-sm"><span aria-hidden="true" className={cn('size-2 rounded-full', value.running ? 'bg-good' : 'bg-bad')} />{value.running ? 'O Postfix está rodando.' : 'O Postfix não está rodando.'}</p>
        <Say told={told} />
      </Panel>
      <ReceiverPanel />
      <Panel title="Fila" note={whole(value.queue.length)} flush tools={<Button type="button" size="sm" variant="outline" disabled={value.queue.length === 0} onClick={() => act('flush')}>Enviar de novo</Button>}>
        {value.queue.length === 0 ? <Nothing icon={<Inbox />} title="Nada esperando" /> : (
          <Table>
            <TableHeader>
              <TableRow><TableHead>De</TableHead><TableHead>Para</TableHead><TableHead>Desde</TableHead><TableHead>Motivo</TableHead><TableHead><span className="sr-only">Ações</span></TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {value.queue.map((each) => (
                <TableRow key={each.id}>
                  <TableCell>{each.from || '(devolução)'}</TableCell>
                  <TableCell>{each.to.join(', ')}</TableCell>
                  <TableCell>{moment(each.at)}</TableCell>
                  <TableCell className="max-w-80 whitespace-normal text-muted-foreground">{each.reason || each.queue}</TableCell>
                  <TableCell><Button type="button" variant="ghost" size="icon-sm" aria-label={`Apagar da fila a mensagem para ${each.to.join(', ')}`} onClick={() => act('delete', { id: each.id })}><Trash2 aria-hidden="true" className="text-bad" /></Button></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>
    </div>
  );
}
