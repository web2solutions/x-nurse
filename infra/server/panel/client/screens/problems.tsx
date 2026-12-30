import { useState } from 'react';
import {
  ArrowRight, BellOff, CircleCheck, CircleHelp, ExternalLink, FileWarning, History as Past, ListChecks, Wrench,
} from 'lucide-react';
import { cn } from 'cn';
import type { TicketState, TicketView, TicketHistoryView } from '../../tickets.ts';
import EvidenceLocation from '../../evidence.ts';
import {
  RangePicker, TimeChart, UptimeBars, useRange,
} from '../chart.tsx';
import Gantt from '../components/charts/gantt.tsx';
import {
  familyOf, fixOf, isActive, placeOf,
} from '../components/widgets/cause.tsx';
import { AppliedFilters, searched } from '../components/widgets/applied.tsx';
import { DeedButton } from '../components/widgets/menu.tsx';
import { State, toneText } from '../components/widgets/state.tsx';
import { DataTable, Pager, SearchField } from '../components/widgets/table.tsx';
import { Button } from '../kit.ts';
import { useAsk, useLive, useNow } from '../live.ts';
import { useInvestigation } from '../components/UI/navigation.ts';
import { hrefOf, usePart, useTab } from '../shell/route.ts';
import {
  Bar, Help, Nothing, Panel, Split, Views, Waiting,
} from '../shell/shells.tsx';
import {
  exact, lasting, many, moment, percent, serviceNames, speed, whole, type Tone,
} from '../words.ts';

const states: Readonly<Record<TicketState, readonly [string, Tone]>> = {
  seen: ['Observando', 'calm'],
  waiting: ['Esperando o Linear', 'warn'],
  open: ['Ticket aberto', 'warn'],
  started: ['Um agente assumiu', 'calm'],
  checking: ['Medindo de novo', 'calm'],
  solved: ['Resolvido', 'good'],
  muted: ['Silenciado', 'calm'],
};
const steps: readonly (readonly [TicketState, string])[] = [
  ['seen', 'O painel viu, e espera durar 5 minutos'], ['open', 'Um ticket por causa, com a prova'], ['started', 'Um agente corrige'], ['checking', 'O painel mede de novo'], ['solved', 'Passou na medida, fecha sozinho'],
];

/** The measure that proves the problem, over time. */
function Proof({ ticket }: { ticket: TicketView }) {
  const [range, setRange] = useRange();
  const { uptime } = useLive('uptime');
  const { key } = ticket;
  const service = /^down:([a-z]+)$/u.exec(key)?.[1];
  const view = service ? uptime?.[service] : null;
  if (view) return <UptimeBars view={view} name={serviceNames[service!] ?? service!} />;
  const chart = (key === 'disk' && {
    title: 'Disco', top: 100, format: (value: number) => percent(value), series: [{ key: 'disk', name: 'Disco' }],
  })
    || (/^(?:failed|error):/u.test(key) && { title: 'Pedidos com falha nossa, por minuto', format: whole, series: [{ key: 'asked.failed', name: 'Falha nossa' }] })
    || (key.startsWith('late:') && { title: 'Tempo de 95% das respostas', format: speed, series: [{ key: 'asked.p95', name: '95%' }] })
    || (key.startsWith('query:') && { title: 'Conexões do banco', format: whole, series: [{ key: 'database.connections', name: 'Abertas' }, { key: 'database.active', name: 'Trabalhando' }] });
  return chart
    ? <TimeChart {...chart} range={range} tools={<RangePicker value={range} onChange={setRange} />} /> : null;
}

function Progress({ ticket }: { ticket: TicketView }) {
  const at = ticket.state === 'waiting' ? 0 : steps.findIndex(([state]) => state === ticket.state);
  return (
    <ol aria-label="Andamento" className="grid gap-0">
      {steps.map(([state, words], index) => {
        const done = index < at || ticket.state === 'solved';
        const now = index === at && ticket.state !== 'solved';
        return (
          <li key={state} aria-current={now ? 'step' : undefined} className="relative grid grid-cols-[24px_1fr] gap-3 pb-4 last:pb-0 not-last:before:absolute not-last:before:top-6 not-last:before:bottom-0 not-last:before:left-[11px] not-last:before:w-px not-last:before:bg-border">
            <span aria-hidden="true" className={cn('grid size-6 place-items-center rounded-full border text-[11px]', done && 'border-good bg-good/15 text-good', now && 'border-ring bg-primary text-primary-foreground')}>{done ? '✓' : index + 1}</span>
            <span className="grid"><strong className={cn('text-[13px]', !done && !now && 'font-normal text-muted-foreground')}>{states[state][0]}</strong><span className="text-xs text-muted-foreground">{words}</span></span>
          </li>
        );
      })}
    </ol>
  );
}

function Detail({ ticket }: { ticket: TicketView }) {
  const now = useNow();
  const { Icon, tone } = familyOf(ticket.key);
  const fix = fixOf(ticket.key);
  const paused = ticket.observation?.state === 'unavailable';
  const [look, setLook] = useState('causa');
  return (
    <article aria-label={ticket.text} className="flex min-h-0 flex-1 flex-col">
      <header className="grid gap-3 border-b p-4">
        <div className="flex items-start gap-3">
          <span aria-hidden="true" className={cn('grid size-10 shrink-0 place-items-center rounded-lg bg-muted', toneText[tone])}><Icon className="size-5" /></span>
          <div className="min-w-0 flex-1"><h2 className="text-lg leading-6 font-semibold">{ticket.text}</h2>
            <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <State tone={states[ticket.state][1]}>{states[ticket.state][0]}</State>
              <span title={exact(ticket.firstAt)}>há {lasting(now - ticket.firstAt)}</span>
              {ticket.reopened > 0 ? <span className="text-warn">voltou {many(ticket.reopened, 'vez', 'vezes')}</span> : null}
              {paused ? <State tone="warn">Medição pausada: fonte sem leitura</State> : null}
              {!ticket.present && ticket.observation?.state === 'current' ? <State tone="calm">Não observado agora</State> : null}
            </p></div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {fix ? <DeedButton deed={fix} variant="default" /> : null}
          {ticket.target ? <Button asChild size="sm" variant={fix ? 'outline' : 'default'}><a href={placeOf(ticket)}>Ver onde acontece<ArrowRight aria-hidden="true" /></a></Button> : null}
          {ticket.identifier && ticket.url ? <Button asChild size="sm" variant="outline"><a href={ticket.url} target="_blank" rel="noopener">{ticket.identifier}<ExternalLink aria-hidden="true" /></a></Button> : null}
          <span className="ml-auto"><Views label="Parte do problema" value={look} onChange={setLook} options={[{ value: 'causa', name: 'Causa' }, { value: 'andamento', name: 'Andamento' }]} /></span>
        </div>
      </header>
      <div className="grid content-start gap-4 overflow-auto p-4">
        {look === 'causa' ? (
          <>
            <section className="flex gap-3 rounded-lg border border-ring/30 bg-primary/10 p-3 text-sm"><Wrench aria-hidden="true" className="mt-0.5 size-4 shrink-0" /><div><h3 className="font-medium">Como corrigir</h3><p className="mt-0.5 text-[13px] text-muted-foreground">{ticket.fix}</p></div></section>
            <Proof ticket={ticket} />
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {([['Visto primeiro', moment(ticket.firstAt)], ['Visto por último', moment(ticket.lastAt)], ['Durou', lasting(ticket.lastAt - ticket.firstAt)], ['Voltou', many(ticket.reopened, 'vez', 'vezes')]] as const).map(([label, words]) => <div key={label} className="rounded-lg bg-muted/50 p-2.5"><dt className="text-xs">{label}</dt><dd className="text-base">{words}</dd></div>)}
            </dl>
            {ticket.note ? <p className="text-[13px] text-muted-foreground">{ticket.note}</p> : null}
            {ticket.target ? null : <p className="text-[13px] text-muted-foreground">Este problema é anterior ao registro dos detalhes. <a href={`#${encodeURIComponent(ticket.screen)}`}>Abrir a área relacionada</a></p>}
          </>
        ) : <Progress ticket={ticket} />}
      </div>
    </article>
  );
}

function Row({ ticket, on, onOpen }: { ticket: TicketView; on: boolean; onOpen: () => void }) {
  const now = useNow();
  const { Icon, tone } = familyOf(ticket.key);
  return (
    <li>
      <button type="button" aria-pressed={on} onClick={onOpen} className={cn('grid w-full cursor-pointer grid-cols-[auto_1fr] gap-3 rounded-lg p-2.5 text-left hover:bg-accent', on && 'bg-accent ring-1 ring-ring/50')}>
        <span aria-hidden="true" className={cn('grid size-8 place-items-center rounded-md bg-muted', toneText[tone])}><Icon className="size-4" /></span>
        <span className="min-w-0"><span className="line-clamp-2 text-[13px] font-medium">{ticket.text}</span>
          <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground"><span className={toneText[states[ticket.state][1]]}>{states[ticket.state][0]}</span>há {lasting(now - ticket.firstAt)}{ticket.identifier ? ` · ${ticket.identifier}` : ''}</span></span>
      </button>
    </li>
  );
}

const filters = [
  { value: 'abertos', name: 'Abertos', of: isActive },
  { value: 'corrigindo', name: 'Corrigindo', of: ({ state }: TicketView) => state === 'started' || state === 'checking' },
  { value: 'quietos', name: 'Calados', of: ({ state }: TicketView) => state === 'muted' || state === 'solved' },
] as const;

/** The reason that a page was not made, when no problem has it any more. */
function Page({ path }: { path: string }) {
  const { pages } = useLive('pages');
  const found = pages?.failures.find((each) => each.path === path);
  return (
    <article className="grid content-start gap-3 p-4">
      <h2 className="flex items-center gap-2 text-lg font-semibold"><FileWarning aria-hidden="true" className="size-5 text-warn" />{path}</h2>
      {found ? <><p className="text-[13px] text-muted-foreground">O site não conseguiu gerar esta página. O motivo:</p><pre>{found.reason}</pre><Button asChild size="sm" variant="outline" className="w-fit"><a href={hrefOf('logs', { aba: 'linhas', de: 'site', texto: path })}>Procurar no log do site</a></Button></> : <Nothing icon={<CircleCheck />} title={pages ? 'Esta página foi gerada' : 'As páginas estão sem leitura'}>{pages ? 'Ela não está entre as que falharam agora.' : null}</Nothing>}
    </article>
  );
}

function Open() {
  const { problems } = useLive('problems', 'pages');
  const { target } = useInvestigation();
  const [chosen] = usePart('problema');
  const [filter, setFilter] = usePart('mostra', 'abertos');
  const [text, setText] = usePart('procura');
  const page = target?.kind === 'page' ? target.path : null;
  if (!problems) return <div className="grid flex-1 place-items-center"><Nothing title="Os problemas atuais estão sem leitura">O histórico continua na outra parte.</Nothing></div>;
  const { of } = filters.find(({ value }) => value === filter) ?? filters[0];
  const wanted = text.trim().toLowerCase();
  const list = problems.tickets.filter((ticket) => of(ticket) && (wanted === '' || `${ticket.text} ${ticket.identifier ?? ''}`.toLowerCase().includes(wanted)));
  const weight = {
    bad: 0, warn: 1, calm: 2, good: 3,
  } as const;
  const sorted = [...list].sort((one, other) => weight[familyOf(one.key).tone] - weight[familyOf(other.key).tone]
    || one.firstAt - other.firstAt);
  const asked = problems.tickets.find(({ key }) => key === chosen) ?? (page === null ? undefined : problems.tickets.find((ticket) => ticket.target?.kind === 'page' && ticket.target.path === page));
  const shown = asked ?? (page === null ? sorted[0] : undefined);
  return (
    <Split
      label="Problemas"
      open={chosen !== '' || page !== null}
      onBack={() => { window.location.hash = hrefOf('problemas', { mostra: filter === 'abertos' ? null : filter, procura: text }); }}
      list={(
        <>
          <div className="grid gap-2 border-b p-3">
            <SearchField label="Procurar problema" value={text} onChange={setText} className="sm:max-w-none" />
            <Views label="Quais mostrar" value={filter} onChange={setFilter} options={filters.map(({ value, name, of: own }) => ({ value, name: `${name} ${problems.tickets.filter(own).length}` }))} />
          </div>
          <AppliedFilters
            applied={[
              ...(filter === 'abertos' ? [] : [{ name: 'Mostra', value: filters.find(({ value }) => value === filter)?.name ?? filter, onClear: () => setFilter('abertos') }]),
              ...searched(text, () => setText('')),
            ]}
            note={many(sorted.length, 'problema', 'problemas')}
          />
          {sorted.length === 0 ? <Nothing icon={filter === 'quietos' ? <BellOff /> : <CircleCheck />} title={filter === 'abertos' && wanted === '' ? 'Nada a corrigir' : 'Nenhum assim'}>{filter === 'abertos' && wanted === '' ? 'O painel mede tudo a cada poucos segundos.' : null}</Nothing> : <ul aria-label="Lista de problemas" className="grid content-start gap-1 overflow-auto p-2">{sorted.map((ticket) => <Row key={ticket.key} ticket={ticket} on={ticket.key === shown?.key} onOpen={() => { window.location.hash = hrefOf('problemas', { problema: ticket.key, mostra: filter === 'abertos' ? null : filter, procura: text }); }} />)}</ul>}
        </>
      )}
    >
      {shown ? <Detail key={shown.key} ticket={shown} /> : null}
      {!shown && page !== null ? <Page path={page} /> : null}
      {!shown && page === null ? <Nothing icon={<ListChecks />} title={chosen === '' ? 'Tudo certo' : 'Este problema não está mais na lista'}>Só vira problema o que dura 5 minutos ou volta.</Nothing> : null}
    </Split>
  );
}

const day = 86_400_000;
function History() {
  const [asked, setAsked] = usePart('dias', '30');
  const days = [7, 30, 90, 180].includes(Number(asked)) ? Number(asked) : 30;
  const [to] = useState(() => Date.now() + 1);
  const [cursors, setCursors] = useState<string[]>([]);
  const { value, busy, problem } = useAsk<TicketHistoryView>({
    kind: 'ticket-history', from: to - days * day, to, before: cursors.at(-1) ?? null,
  });
  const go = (ticket: TicketView) => { window.location.hash = ticket.target ? EvidenceLocation.href(ticket.target) : hrefOf('problemas', { problema: ticket.key }); };
  const spans = (value?.rows ?? []).slice(0, 14).sort((one, other) => one.firstAt - other.firstAt);
  return (
    <div className="grid min-h-0 flex-1 gap-3 p-3 sm:p-4 lg:grid-rows-[minmax(200px,2fr)_minmax(0,3fr)] lg:overflow-hidden">
      <Panel title="Quanto cada um durou" icon={<Past />} note={value ? many(value.total, 'problema', 'problemas') : undefined} help="Da primeira à última vez que o painel viu cada causa. As mudanças de estado do meio não são guardadas." tools={<Views label="Período" value={String(days)} onChange={(next) => { setCursors([]); setAsked(next); }} options={[7, 30, 90, 180].map((each) => ({ value: String(each), name: `${each} dias` }))} />}>
        {spans.length > 0 ? <Gantt label="Duração de cada problema" spans={spans.map((ticket) => ({
          key: ticket.key, name: ticket.text, from: Math.max(ticket.firstAt, to - days * day), to: ticket.completedAt ?? Math.max(ticket.lastAt, ticket.firstAt + 60_000), tone: ticket.state === 'solved' ? 'good' : familyOf(ticket.key).tone, onOpen: () => go(ticket),
        }))} /> : null}
        {spans.length === 0 && busy ? <Waiting /> : null}
        {spans.length === 0 && !busy ? <Nothing icon={<CircleCheck />} title={problem ?? 'Nenhum problema neste período'} /> : null}
      </Panel>
      <Panel title="Todos" icon={<ListChecks />} flush className="max-lg:min-h-96">
        <div className="flex h-full min-h-0 flex-col"><DataTable
          name="problemas"
          label="Histórico de problemas"
          rows={value?.rows ?? []}
          keyOf={({ key }) => key}
          onOpen={go}
          columns={[
            {
              key: 'text', name: 'Problema', className: 'max-w-[32rem]', value: ({ text }) => text, cell: ({ text }) => <span className="line-clamp-2">{text}</span>,
            },
            {
              key: 'state', name: 'Estado', value: ({ state }) => states[state][0], cell: ({ state }) => <State tone={states[state][1]}>{states[state][0]}</State>,
            },
            {
              key: 'ticket', name: 'Ticket', from: 'sm', value: ({ identifier }) => identifier, cell: ({ identifier, url }) => (url ? <a href={url} target="_blank" rel="noopener">{identifier}</a> : '—'),
            },
            {
              key: 'first', name: 'Começou', from: 'md', value: ({ firstAt }) => moment(firstAt), cell: ({ firstAt }) => moment(firstAt),
            },
            {
              key: 'last', name: 'Visto por último', from: 'lg', value: ({ lastAt }) => moment(lastAt), cell: ({ lastAt }) => moment(lastAt),
            },
            {
              key: 'done', name: 'Concluído', from: 'md', value: ({ completedAt }) => (completedAt ? moment(completedAt) : ''), cell: ({ completedAt }) => (completedAt ? moment(completedAt) : '—'),
            },
            {
              key: 'reopened', name: 'Voltou', from: 'lg', right: true, value: ({ reopened }) => reopened, cell: ({ reopened }) => whole(reopened),
            },
          ]}
          empty={busy ? <div className="p-4"><Waiting /></div> : <Nothing title={problem ?? 'Nada neste período'} />}
          pager={<Pager words={value ? `Página ${cursors.length + 1} · ${many(value.total, 'problema', 'problemas')}${value.coverage.from === null ? '' : `, guardados desde ${moment(value.coverage.from)}`}` : 'Lendo…'} first={busy || cursors.length === 0} last={busy || !value?.more} onBack={() => setCursors(cursors.slice(0, -1))} onNext={() => { if (value?.next) setCursors([...cursors, value.next]); }} />}
        /></div>
      </Panel>
    </div>
  );
}

/** 040/FR-012: what harms a visitor or the server, with its proof and its correction. */
export default function Problems() {
  const tab = useTab(['abertos', 'historico'] as const);
  const { problems } = useLive('problems');
  const count = problems?.tickets.filter(isActive).length ?? 0;
  const tracker = problems?.tracker;
  return (
    <>
      <Bar screen="problemas" tab={tab} tabs={[{ key: 'abertos', name: 'Abertos', ...(count > 0 ? { count, tone: 'warn' as const } : {}) }, { key: 'historico', name: 'Histórico' }]}>
        {tracker ? <State tone={tracker === 'good' ? 'good' : 'warn'}>{{ good: 'Linear ligado', 'no-key': 'Falta a chave do Linear', away: 'Linear sem resposta' }[tracker]}</State> : null}
        <Help label="Como funciona">
          <p className="flex items-center gap-1.5 font-medium"><CircleHelp aria-hidden="true" className="size-4" />Como um problema anda</p>
          <ol className="mt-1.5 grid list-decimal gap-1 pl-4 text-muted-foreground">{steps.map(([state, words]) => <li key={state}>{words}.</li>)}</ol>
          {tracker === 'no-key' ? <><p className="mt-2">Sem a chave, os problemas ficam só aqui. No terminal do seu computador:</p><code className="mt-1 block text-xs [overflow-wrap:anywhere]">printf %s &quot;$LINEAR_API_KEY&quot; | ssh admin@SERVIDOR sudo xnurse-secret LINEAR_API_KEY</code></> : null}
        </Help>
      </Bar>
      {tab === 'abertos' ? <Open /> : <History />}
    </>
  );
}
