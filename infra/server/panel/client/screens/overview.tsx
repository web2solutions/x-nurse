import {
  Activity, ArrowRight, CircleCheck, Cpu, HeartPulse, History, Mail, MemoryStick, Route, Server, Timer,
  TriangleAlert, Users,
} from 'lucide-react';
import EvidenceLocation from '../../evidence.ts';
import type { TicketView } from '../../tickets.ts';
import { TimeChart, useRange } from '../chart.tsx';
import Rack from '../components/drawings/rack.tsx';
import TrafficMap, { allPassing } from '../components/drawings/traffic-map.tsx';
import {
  familyOf, fixOf, isActive, placeOf,
} from '../components/widgets/cause.tsx';
import { Kpi, useSparks } from '../components/widgets/kpi.tsx';
import { DeedButton } from '../components/widgets/menu.tsx';
import Spark from '../components/widgets/spark.tsx';
import { toneText } from '../components/widgets/state.tsx';
import { Timeline } from '../components/widgets/timeline.tsx';
import { Button } from '../kit.ts';
import { useLive, useNow, useTrail } from '../live.ts';
import { hrefOf } from '../shell/route.ts';
import {
  Board, Kpis, Nothing, Panel, Waiting,
} from '../shell/shells.tsx';
import {
  appsOf, servicesOf, share, type ServiceCard,
} from '../states.ts';
import {
  bytes, lasting, many, percent, serviceNames, speed, uptimeWords, whole, type Tone,
} from '../words.ts';

function Headline({ tickets, down, partial }: {
  tickets: readonly TicketView[];
  down: readonly ServiceCard[];
  partial: boolean
}) {
  const tone: Tone = (down.length > 0 && 'bad') || ((tickets.length > 0 || partial) && 'warn') || 'good';
  const Icon = tone === 'good' ? CircleCheck : TriangleAlert;
  const words = (down.length > 0 && `${down.map(({ name }) => name).join(', ')}: precisa de você`)
    || (tickets.length > 0 && 'Tudo no ar, com pontos a corrigir')
    || (partial && 'Há fontes sem leitura') || 'Tudo no ar';
  // The button corrects what the words name, and nothing else. The others have their own button below.
  const [worst] = down;
  const fix = fixOf(worst ? `down:${worst.key}` : (tickets[0]?.key ?? ''));
  const why = worst ? `${worst.state[0]}. ${worst.lines[0] ?? worst.what}` : tickets[0]?.text;
  return (
    <section aria-label="Agora" data-tone={tone} className="flex flex-wrap items-center gap-x-3 gap-y-2 lg:col-span-12">
      <span aria-hidden="true" className={`grid size-9 place-items-center rounded-lg bg-muted ${toneText[tone]}`}><Icon className="size-5" /></span>
      <div className="min-w-0 flex-1 basis-56"><h2 className="text-lg leading-6 font-semibold">{words}</h2>
        <p className="line-clamp-2 text-[13px] text-muted-foreground lg:line-clamp-1">{why ?? 'O painel mede tudo a cada poucos segundos.'}</p></div>
      {fix ? <DeedButton deed={fix} variant="default" size="default" /> : null}
      {!fix && worst ? <Button asChild><a href={worst.target ? EvidenceLocation.href(worst.target) : `#${worst.screen}`}>Abrir {worst.name}<ArrowRight aria-hidden="true" /></a></Button> : null}
      {tickets.length > 0 ? <Button asChild variant="outline"><a href="#problemas">Ver {many(tickets.length, 'problema', 'problemas')}</a></Button> : null}
    </section>
  );
}

function Causes({ tickets }: { tickets: readonly TicketView[] }) {
  const now = useNow();
  if (tickets.length === 0) return <Nothing icon={<CircleCheck />} title="Nada a fazer">Só vira problema o que dura 5 minutos ou volta.</Nothing>;
  return (
    <ul className="grid gap-2">
      {tickets.slice(0, 5).map((ticket) => {
        const { Icon, tone } = familyOf(ticket.key);
        const fix = fixOf(ticket.key);
        return (
          <li key={ticket.key} className="grid grid-cols-[auto_1fr_auto] items-center gap-3 rounded-lg border bg-background/60 p-2.5">
            <span aria-hidden="true" className={`grid size-8 place-items-center rounded-md bg-muted ${toneText[tone]}`}><Icon className="size-4" /></span>
            <span className="min-w-0"><a href={hrefOf('problemas', { problema: ticket.key })} className="line-clamp-2 text-[13px] font-medium text-foreground no-underline hover:underline">{ticket.text}</a>
              <span className="text-xs text-muted-foreground">há {lasting(now - ticket.firstAt)}{ticket.identifier ? ` · ${ticket.identifier}` : ''}</span></span>
            {fix ? <DeedButton deed={fix} size="xs" /> : <Button asChild variant="outline" size="xs"><a href={placeOf(ticket)}>Ver onde<ArrowRight aria-hidden="true" /></a></Button>}
          </li>
        );
      })}
    </ul>
  );
}

/** 040/FR-025: whether the server is well, what changed, and what to do, in one look. */
export default function Overview() {
  const state = useLive('host', 'nginx', 'uptime', 'release', 'processes', 'services', 'database', 'cache', 'pages', 'backup', 'jobs', 'mailWaiting', 'mail', 'problems', 'units', 'origins', 'events');
  const now = useNow();
  const trail = useTrail();
  const [range] = useRange();
  const sparks = useSparks(['asked.all', 'asked.errors', 'asked.p95', 'cpu', 'memory'], range);
  const {
    host, uptime, events, mail,
  } = state;
  const cards = [...appsOf(state, now), ...servicesOf(state, now)];
  const down = cards.filter(({ state: [, tone] }) => tone === 'bad');
  const partial = cards.some(({ state: [label] }) => label === 'Sem leitura');
  const tickets = (state.problems?.tickets ?? []).filter(isActive);
  const worst = (['site', 'app', 'api'] as const).flatMap((key) => {
    const value = uptime?.[key]?.percent[1];
    return value === null || value === undefined ? [] : [{ key, value }];
  }).sort((one, other) => one.value - other.value)[0];
  const last = (key: string) => sparks[key]?.points.at(-1)?.[1] ?? null;
  const asked = last('asked.all');
  const failed = asked ? ((last('asked.errors') ?? 0) / asked) * 100 : 0;
  const passing = allPassing(state);
  const late = last('asked.p95');
  const active = (host?.cpus ?? []).filter(({ endedAt }) => endedAt === null);
  const memory = host ? share(host.memory.usedBytes, host.memory.totalBytes) : 0;
  const days = worst ? uptime![worst.key]!.days.slice(-30) : [];
  return (
    <Board className="lg:grid-rows-[auto_auto_minmax(300px,1.15fr)_minmax(230px,1fr)]">
      <Headline tickets={tickets} down={down} partial={partial} />
      <Kpis>
        <Kpi range={range} icon={<HeartPulse />} label="No ar em 24 h" href={hrefOf('servidor', { aba: 'servicos' })} value={uptimeWords(worst?.value ?? null)} note={worst ? serviceNames[worst.key] : undefined} tone={worst && worst.value < 99 ? 'bad' : 'calm'}>
          <span aria-hidden="true" title="Últimos 30 dias" className="mt-auto flex h-7 items-end gap-px">{days.map(({ at, percent: value }) => <i key={at} className={`h-5 flex-1 rounded-[2px] ${(value === null && 'bg-muted') || (value! >= 99.9 && 'bg-good') || (value! >= 98 && 'bg-warn') || 'bg-bad'}`} />)}</span>
        </Kpi>
        <Kpi range={range} icon={<Activity />} label="Pedidos/min" href={hrefOf('acessos', { aba: 'pedidos' })} value={asked === null ? '—' : whole(asked)} spark={sparks['asked.all']} />
        <Kpi range={range} icon={<TriangleAlert />} label="Sem página" href={hrefOf('acessos', { aba: 'pedidos', causa: 'errors' })} value={asked === null ? '—' : `${whole(last('asked.errors') ?? 0)}/min`} note={asked ? `${percent(failed, 1)} do total` : undefined} spark={sparks['asked.errors']} good="down" tone={failed >= 5 ? 'warn' : 'calm'} />
        <Kpi range={range} icon={<Timer />} label="95% em até" href="#nginx" value={late === null ? '—' : speed(late)} spark={sparks['asked.p95']} good="down" tone={late !== null && late > 3000 ? 'warn' : 'calm'} />
        <Kpi range={range} icon={<Cpu />} label={`${many(active.length, 'CPU', 'CPUs')}`} href={EvidenceLocation.href({ screen: 'servidor', kind: 'host', measure: 'cpu' })} value={percent(host?.cpuPercent)} note="média" tone={(host?.cpuPercent ?? 0) >= 90 ? 'bad' : 'calm'} good="down" spark={sparks.cpu}>
          <span className="mt-auto grid h-7 grid-flow-col gap-2">{active.slice(0, 4).map((cpu) => <span key={cpu.historyKey} title={`CPU ${cpu.id.replace('cpu', '')}: ${percent(cpu.percent)}`} className="min-w-0"><Spark className="h-7" top={100} values={trail.flatMap(({ cpus }) => cpus[cpu.historyKey] ?? [])} /></span>)}</span>
        </Kpi>
        <Kpi range={range} icon={<MemoryStick />} label="Memória" href={EvidenceLocation.href({ screen: 'servidor', kind: 'host', measure: 'memory' })} value={percent(host ? memory : null)} note={host ? `${bytes(host.memory.usedBytes)}` : undefined} top={100} spark={sparks.memory} good="down" tone={memory >= 90 ? 'bad' : 'calm'} />
        <Kpi range={range} icon={<Mail />} label="E-mails em 24 h" href={hrefOf('email', { aba: 'indicadores' })} value={mail ? whole(mail.received) : '—'} note={(mail?.receiver?.answers === false && 'não está recebendo') || (mail ? many(mail.unread, 'não lida', 'não lidas') : undefined)} tone={(mail?.receiver?.answers === false && 'bad') || (mail && mail.stuck > 0 ? 'warn' : 'calm')}>
          {mail ? <span className="mt-auto flex h-7 items-end truncate text-xs text-muted-foreground">{whole(mail.spam)} spam · {many(mail.refused, 'recusa', 'recusas')} · fila {whole(mail.waiting)}</span> : null}
        </Kpi>
      </Kpis>
      <Panel title="Caminho das visitas" icon={<Route />} className="lg:col-span-8" topics={['nginx', 'uptime']} note={passing === null ? undefined : `${many(passing, 'pedido', 'pedidos')} em 5 min`} help="Conta cada pedido dos últimos 5 minutos, pelo registro do nginx. O painel e as checagens do servidor não entram. As partes somam o total do nginx. Amarela: houve falha. Vermelha: tudo falhou, ou a parte está fora do ar. O que o firewall descarta não chega ao nginx e não é contado. As transações do PostgreSQL incluem as leituras do painel."><TrafficMap state={state} /></Panel>
      <Panel title="Servidor" icon={<Server />} className="lg:col-span-4" topics={['host']} note={host ? `ligado há ${lasting(now - host.bootedAt)}` : undefined}>{host ? <Rack host={host} units={state.units} /> : <Waiting />}</Panel>
      <Panel title="Precisa de você" icon={<TriangleAlert />} className="lg:col-span-4" topics={['problems']}>{state.problems ? <Causes tickets={tickets} /> : <Waiting />}</Panel>
      <Panel title="Pedidos no tempo" icon={<Users />} className="lg:col-span-5">
        <TimeChart fill title="Pedidos por minuto" range={range} format={whole} series={[{ key: 'asked.all', name: 'Todos' }, { key: 'asked.errors', name: 'Sem página' }]} onOpen={{ name: 'Clique para ver os pedidos', go: (at) => { window.location.hash = `acessos?aba=pedidos&em=${at}`; } }} />
      </Panel>
      <Panel title="Aconteceu" icon={<History />} className="lg:col-span-3" topics={['events']} tools={<Button asChild variant="ghost" size="xs"><a href={hrefOf('firewall', { aba: 'historico' })}>Tudo</a></Button>}>
        {events ? <Timeline events={events.slice(0, 12)} /> : <Waiting />}
      </Panel>
    </Board>
  );
}
