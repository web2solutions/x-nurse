import { useState } from 'react';
import type { TicketState, TicketHistoryView } from '../../tickets.ts';
import EvidenceLocation from '../../evidence.ts';
import { useAsk, useLive, useNow } from '../live.ts';
import { useInvestigation } from '../components/UI/navigation.ts';
import {
  Card, Chip, Empty, Loading,
} from '../parts.tsx';
import { lasting, moment, type Tone } from '../words.ts';
import {
  Button, NativeSelect, NativeSelectOption, Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '../kit.ts';

const states: Readonly<Record<TicketState, readonly [string, Tone]>> = {
  seen: ['Observando', 'calm'],
  waiting: ['Esperando o Linear', 'warn'],
  open: ['Ticket aberto', 'warn'],
  started: ['Um agente assumiu', 'calm'],
  checking: ['Medindo de novo', 'calm'],
  solved: ['Resolvido', 'good'],
  muted: ['Silenciado', 'calm'],
};
const steps: readonly TicketState[] = ['open', 'started', 'checking', 'solved'];

function HistoryRecords({ days }: { days: number }) {
  const [to] = useState(() => Date.now() + 1);
  const [cursors, setCursors] = useState<string[]>([]);
  const { value, busy, problem } = useAsk<TicketHistoryView>({
    kind: 'ticket-history',
    from: to - days * 86_400_000,
    to,
    before: cursors.at(-1) ?? null,
  });
  return <div className="stack">
    <p className="subtle">Última ocorrência retida de cada causa, incluindo problemas abertos.
      Mudanças anteriores de estado não eram registradas; esta lista não inventa uma linha do tempo.</p>
    {value ? <p className="subtle">{value.total} ocorrências no período.
      Evidências retidas desde {value.coverage.from === null ? 'nenhum registro' : moment(value.coverage.from)}.
      Retenção de até 180 dias; não comprova cobertura contínua.</p> : null}
    {problem ? <Empty>{problem}</Empty> : null}
    {busy && !value ? <Loading /> : null}
    {value?.rows.length === 0 ? <Empty>Nenhuma ocorrência retida neste período.</Empty> : null}
    <div className="scroll" aria-busy={busy}><Table>
      <TableHeader><TableRow>
        <TableHead>Problema</TableHead>
        <TableHead>Ticket</TableHead>
        <TableHead>Primeira observação</TableHead>
        <TableHead>Última observação</TableHead>
        <TableHead>Concluído em</TableHead>
        <TableHead>Estado atual</TableHead>
        <TableHead>Resultado</TableHead>
      </TableRow></TableHeader>
      <TableBody>{value?.rows.map((ticket) => <TableRow key={ticket.key}>
        <TableCell>{ticket.target ? <a href={EvidenceLocation.href(ticket.target)}>{ticket.text}</a> : ticket.text}
          {!ticket.target ? <span className="subtle">Contexto não registrado nesta ocorrência.</span> : null}</TableCell>
        <TableCell>{ticket.url ? <a href={ticket.url} target="_blank" rel="noopener">{ticket.identifier}</a> : '—'}</TableCell>
        <TableCell>{moment(ticket.firstAt)}</TableCell><TableCell>{moment(ticket.lastAt)}</TableCell>
        <TableCell>{ticket.completedAt === null ? '—' : moment(ticket.completedAt)}</TableCell>
        <TableCell><Chip tone={states[ticket.state][1]}>{states[ticket.state][0]}</Chip></TableCell>
        <TableCell>{ticket.note || 'Sem nota adicional'}{ticket.reopened > 0 ? ` · ${ticket.reopened} reaberturas` : ''}</TableCell>
      </TableRow>)}</TableBody>
    </Table></div>
    <div className="row end">
      <Button type="button" variant="outline" size="sm" disabled={busy || cursors.length === 0}
        onClick={() => setCursors(cursors.slice(0, -1))}>Mais recentes</Button>
      <Button type="button" variant="outline" size="sm" disabled={busy || !value?.more}
        onClick={() => { if (value?.next) setCursors([...cursors, value.next]); }}>Mais antigos</Button>
    </div>
  </div>;
}

function History() {
  const investigation = useInvestigation();
  const selected = Number(new URLSearchParams(investigation.hash.split('?')[1]).get('dias') ?? 180);
  const days = [7, 30, 90, 180].includes(selected) ? selected : 180;
  return <Card title="Histórico retido" wide tools={<label>Período
    <NativeSelect value={days} onChange={({ target }) => {
      const params = new URLSearchParams(window.location.hash.split('?')[1]);
      params.set('dias', target.value);
      window.location.hash = `problemas?${params}`;
    }}>{[7, 30, 90, 180].map((period) => (
      <NativeSelectOption key={period} value={period}>{period} dias</NativeSelectOption>
    ))}</NativeSelect>
  </label>}><HistoryRecords key={days} days={days} /></Card>;
}

export default function Problems() {
  const { problems } = useLive('problems');
  const now = useNow();
  if (!problems) {
    return <><Card title="Problemas atuais" wide>
      <Empty>Os problemas atuais estão sem leitura. O histórico retido continua disponível abaixo.</Empty>
    </Card><History /></>;
  }
  const active = problems.tickets.filter(({ state, present, observation }) => state !== 'solved' && state !== 'muted'
    && !(state === 'seen' && !present && observation?.state === 'current'));
  return (
    <>
      <Card
        title="Como funciona"
        wide
        chip={
          <Chip tone={problems.tracker === 'good' ? 'good' : 'warn'}>
            {
              {
                good: 'Linear ligado',
                'no-key': 'Falta a chave do Linear',
                away: 'Linear sem resposta',
              }[problems.tracker]
            }
          </Chip>
        }
      >
        <ol className="path">
          <li>
            <strong>O painel mede</strong>
            <span>Só vira problema o que dura 5 minutos ou volta.</span>
          </li>
          <li>
            <strong>Abre um ticket</strong>
            <span>Um por causa, com provas e como corrigir.</span>
          </li>
          <li>
            <strong>Um agente corrige</strong>
            <span>E conclui o ticket no Linear.</span>
          </li>
          <li>
            <strong>O painel mede de novo</strong>
            <span>Passou, fecha. Não passou, reabre.</span>
          </li>
        </ol>
        {problems.tracker === 'no-key' ? (
          <p className="hint">
            Sem a chave, os problemas ficam aqui e na fila. No terminal do seu computador:{' '}
            <code>
              printf %s &quot;$LINEAR_API_KEY&quot; | ssh admin@SERVIDOR sudo xnurse-secret
              LINEAR_API_KEY
            </code>
          </p>
        ) : null}
      </Card>
      <Card
        title={active.length === 0 ? 'Nenhum problema agora' : `${active.length} em acompanhamento`}
        wide
      >
        {active.length === 0 ? (
          <Empty>O painel continua medindo tudo a cada poucos segundos.</Empty>
        ) : (
          <ul className="problems">
            {active.map((ticket) => (
              <li key={ticket.key}>
                <div className="row">
                  <Chip tone={states[ticket.state][1]}>{states[ticket.state][0]}</Chip>
                  {ticket.observation?.state === 'unavailable'
                    ? <Chip tone="warn">Medição pausada: fonte sem leitura</Chip> : null}
                  {!ticket.present && ticket.observation?.state === 'current'
                    ? <Chip tone="calm">Não observado agora</Chip> : null}
                  {ticket.identifier && ticket.url ? (
                    <a href={ticket.url} target="_blank" rel="noopener">
                      {ticket.identifier}
                    </a>
                  ) : null}
                  <span className="subtle">há {lasting(now - ticket.firstAt)}</span>
                </div>
                <h3>{ticket.text}</h3>
                <p>{ticket.fix}</p>
                {ticket.note ? <p className="subtle">{ticket.note}</p> : null}
                {steps.includes(ticket.state) ? (
                  <ol className="dots" aria-label="Andamento">
                    {steps.map((step) => (
                      <li
                        key={step}
                        aria-current={step === ticket.state ? 'step' : undefined}
                        data-done={steps.indexOf(step) < steps.indexOf(ticket.state) || undefined}
                      >
                        {states[step][0]}
                      </li>
                    ))}
                  </ol>
                ) : null}
                {ticket.target ? (
                  <a className="more" href={EvidenceLocation.href(ticket.target)}>
                    Ver onde acontece
                  </a>
                ) : (
                  <div className="stack">
                    <p className="subtle">
                      Esta ocorrência é anterior ao registro dos detalhes. Seu contexto não foi guardado.
                    </p>
                    <a className="more" href={`#${encodeURIComponent(ticket.screen)}`}>
                      Abrir a área relacionada
                    </a>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
      <History />
    </>
  );
}
