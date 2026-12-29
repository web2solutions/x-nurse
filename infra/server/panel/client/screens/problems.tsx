import type { TicketState } from '../../tickets.ts';
import EvidenceLocation from '../../evidence.ts';
import { useLive, useNow } from '../live.ts';
import {
  Card, Chip, Empty, Loading,
} from '../parts.tsx';
import { lasting, moment, type Tone } from '../words.ts';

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

export default function Problems() {
  const { problems } = useLive('problems');
  const now = useNow();
  if (!problems) {
    return <Loading />;
  }
  const active = problems.tickets.filter(({ state }) => state !== 'solved' && state !== 'muted');
  const past = problems.tickets.filter(({ state }) => state === 'solved' || state === 'muted');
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
        title={active.length === 0 ? 'Nenhum problema agora' : `${active.length} em aberto`}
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
      {past.length > 0 ? (
        <Card title="Últimos 7 dias" wide>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Problema</th>
                  <th>Ticket</th>
                  <th>Fim</th>
                  <th>Resultado</th>
                </tr>
              </thead>
              <tbody>
                {past.map((ticket) => (
                  <tr key={ticket.key}>
                    <td>
                      {ticket.target ? (
                        <a href={EvidenceLocation.href(ticket.target)}>{ticket.text}</a>
                      ) : ticket.text}
                    </td>
                    <td>
                      {ticket.url ? (
                        <a href={ticket.url} target="_blank" rel="noopener">
                          {ticket.identifier}
                        </a>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td>{ticket.completedAt ? moment(ticket.completedAt) : '—'}</td>
                    <td>{ticket.note || states[ticket.state][0]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}
    </>
  );
}
