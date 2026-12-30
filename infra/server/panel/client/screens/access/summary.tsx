import {
  Bot, CalendarClock, Globe, Link2Off, ServerCrash, Skull, Timer, TriangleAlert, Users, Waypoints,
} from 'lucide-react';
import type { Cause } from '../../../origins.ts';
import type { FlowRow, PointRow, TrafficView } from '../../../requests.ts';
import { siteNames } from '../../../nginx-settings.ts';
import { ranges, useRange, type RangeValue } from '../../chart.tsx';
import Dots from '../../components/charts/dots.tsx';
import Flow, { type FlowLink, type FlowNode } from '../../components/charts/flow.tsx';
import WorldMap from '../../components/charts/world-map.tsx';
import Country from '../../components/UI/country.tsx';
import Heatmap from '../../components/widgets/heatmap.tsx';
import { useInvestigation } from '../../components/UI/navigation.ts';
import { Kpi, useSparks } from '../../components/widgets/kpi.tsx';
import { useAsk, useNow } from '../../live.ts';
import { stepOf } from '../../shell/period.ts';
import { hrefOf } from '../../shell/route.ts';
import {
  Board, Kpis, Nothing, Panel, Waiting,
} from '../../shell/shells.tsx';
import {
  causes, countryOf, kinds, many, percent, whole,
} from '../../words.ts';

const requests = (params: Readonly<Record<string, string | number | null>>) => hrefOf('acessos', { aba: 'pedidos', ...params });
export const causeColors: Readonly<Partial<Record<Cause, string>>> = {
  fine: 'var(--chart-2)', failed: 'var(--bad)', late: 'var(--chart-5)', 'broken-link': 'var(--warn)', limited: 'var(--chart-4)', probe: 'var(--chart-3)',
};
const minute = 60_000;
/** The period of the header, which moves once a minute, or less in a long one. */
function usePeriod(minutes: number): { from: number; to: number } {
  const step = stepOf(minutes);
  const to = Math.floor(useNow() / step) * step + step;
  return { from: to - minutes * minute, to };
}

const shownCountries = 6;
function Paths({ minutes }: { minutes: number }) {
  const { value, problem } = useAsk<FlowRow[]>({ kind: 'flows', ...usePeriod(minutes) });
  if (!value) return problem ? <Nothing title="Sem leitura">{problem}</Nothing> : <Waiting />;
  if (value.length === 0) return <Nothing title="Ninguém neste período" />;
  const byCountry = new Map<string, number>();
  value.forEach(({ country, count }) => byCountry.set(country, (byCountry.get(country) ?? 0) + count));
  const large = [...byCountry].sort((one, other) => other[1] - one[1]).slice(0, shownCountries)
    .map(([country]) => country);
  const nodes = new Map<string, FlowNode>();
  const links = new Map<string, FlowLink>();
  const join = (from: FlowNode, to: FlowNode, count: number) => {
    nodes.set(from.key, from).set(to.key, to);
    const key = `${from.key}>${to.key}`;
    links.set(key, { source: from.key, target: to.key, value: (links.get(key)?.value ?? 0) + count });
  };
  value.forEach(({
    country, kind, host, cause, count,
  }) => {
    const known = large.includes(country);
    const place: FlowNode = {
      key: `c:${known ? country : 'more'}`, name: known ? countryOf(country || null) : 'Outros países', color: 'var(--chart-1)', ...(known && country ? { href: requests({ pais: country }) } : {}),
    };
    const who: FlowNode = {
      key: `k:${kind}`, name: kinds[kind].more, color: (kind === 'attack' && 'var(--bad)') || (kind === 'robot' && 'var(--chart-3)') || 'var(--chart-1)', href: requests({ quem: kind }),
    };
    const where: FlowNode = {
      key: `h:${host}`, name: host.split('.')[0] === 'x-coach' ? 'Site e app' : host.split('.')[0]!, color: 'var(--muted-foreground)', href: requests({ host }),
    };
    const what: FlowNode = {
      key: `r:${cause}`, name: causes[cause].name, color: causeColors[cause] ?? 'var(--muted-foreground)', href: requests({ causa: cause }),
    };
    join(place, who, count);
    join(who, where, count);
    join(where, what, count);
  });
  return <Flow label="Caminho dos pedidos por país, quem é, endereço e resultado" nodes={[...nodes.values()]} links={[...links.values()]} />;
}

function Times({ minutes }: { minutes: number }) {
  const period = usePeriod(minutes);
  const { value } = useAsk<PointRow[]>({ kind: 'points', ...period });
  const investigation = useInvestigation();
  if (!value) return <Waiting />;
  return (
    <Dots
      label="Tempo de resposta de cada pedido"
      {...period}
      limit={1000}
      dots={value.map(({
        id, at, ms, host, path, status, cause,
      }) => ({
        id, at, value: ms, color: causeColors[cause] ?? 'var(--muted-foreground)', name: `${status} ${causes[cause].name} · ${host}${path}`,
      }))}
      onOpen={(id) => investigation.open({ screen: 'acessos', kind: 'request', id })}
      onChoose={(from, to) => { window.location.hash = requests({ de: from, ate: to }); }}
    />
  );
}

function Summary({ range }: { range: RangeValue }) {
  // The former numbers of the same period stay while the next ones come, and leave when these fail.
  const { value: origins, problem } = useAsk<TrafficView>({ kind: 'traffic', ...usePeriod(Number(range)) });
  const sparks = useSparks(['asked.all', 'asked.errors', 'asked.failed'], range);
  const rangeName = ranges.find(({ value }) => value === range)?.name;
  const go = (href: string) => { window.location.hash = href; };
  const of = (kind: 'person' | 'robot' | 'attack') => origins?.kinds.find((each) => each.kind === kind);
  const total = origins?.causes.reduce((sum, { count }) => sum + count, 0) ?? 0;
  const failed = origins?.causes.filter(({ cause }) => cause !== 'fine').reduce((sum, { count }) => sum + count, 0) ?? 0;
  const ours = origins?.causes.filter(({ cause }) => ['failed', 'late', 'broken-link'].includes(cause)).reduce((sum, { count }) => sum + count, 0) ?? 0;
  // Without a reading there is no number, and a zero would say that nobody came.
  const unread = problem ? 'sem leitura' : 'lendo';
  const say = (count: number) => (origins ? whole(count) : '—');
  const kindNote = (kind: 'person' | 'robot' | 'attack') => (origins ? many(of(kind)?.requests ?? 0, 'pedido', 'pedidos') : unread);
  return (
    <Board className="lg:grid-rows-[auto_minmax(250px,1fr)_minmax(250px,1fr)]">
      <Kpis label={`Período: ${rangeName}`}>
        <Kpi range={range} icon={<Users />} label="Pessoas" href={requests({ quem: 'person' })} value={say(of('person')?.origins ?? 0)} note={kindNote('person')} />
        <Kpi range={range} icon={<Bot />} label="Robôs" href={requests({ quem: 'robot' })} value={say(of('robot')?.origins ?? 0)} note={kindNote('robot')} />
        <Kpi range={range} icon={<Skull />} label="Ataques" href={requests({ quem: 'attack' })} value={say(of('attack')?.origins ?? 0)} note={kindNote('attack')} tone={(of('attack')?.origins ?? 0) > 0 ? 'warn' : 'calm'} />
        <Kpi range={range} icon={<TriangleAlert />} label="Sem página" href={requests({ causa: 'errors' })} value={say(failed)} note={origins ? `${percent(total === 0 ? 0 : (failed / total) * 100, 1)} do total` : unread} spark={sparks['asked.errors']} good="down" />
        <Kpi range={range} icon={<ServerCrash />} label="Culpa nossa" href={requests({ causa: 'ours' })} value={say(ours)} note="falha, demora ou link" good="down" tone={ours > 0 ? 'bad' : 'calm'} />
      </Kpis>
      <Panel title="De onde vêm" icon={<Globe />} className="lg:col-span-7" note={origins ? many(origins.countries.filter(({ country }) => country).length, 'país', 'países') : undefined} help="Pedidos do período escolhido no alto. Círculo maior, mais pedidos. Vermelho tem origem de ataque. Gire a roda para aproximar, ou troque para o globo e arraste.">
        {origins ? (
          <div className="grid h-full gap-4 md:grid-cols-[1fr_180px]">
            <WorldMap
              counts={Object.fromEntries(origins.countries.map(({ country, requests: count }) => [country, count]))}
              attacks={origins.attacked}
              onPick={(country) => go(requests({ pais: country }))}
            />
            <ul aria-label="Pedidos por país" className="grid max-h-full min-h-0 content-start gap-0.5 overflow-auto text-[13px] max-md:max-h-52">
              {origins.countries.slice(0, 40).map(({ country, requests: count }) => {
                const words = <><Country code={country || null} /><strong className="ml-auto tabular-nums">{whole(count)}</strong></>;
                return <li key={country}>{country ? <a href={requests({ pais: country })} className="flex min-h-8 items-center gap-2 rounded-md px-1.5 text-foreground no-underline hover:bg-accent">{words}</a> : <span className="flex min-h-8 items-center gap-2 px-1.5">{words}</span>}</li>;
              })}
            </ul>
          </div>
        ) : (problem && <Nothing title="Sem leitura">{problem}</Nothing>) || <Waiting />}
      </Panel>
      <Panel title="Quem pediu, onde, e o que recebeu" icon={<Waypoints />} className="lg:col-span-5" note={rangeName} help="Cada faixa é um caminho: país, quem é, endereço e resultado. A largura cresce com a quantidade. Aponte uma parte para ver só o caminho dela, ou clique para abrir os pedidos."><Paths minutes={Number(range)} /></Panel>
      <Panel title="Tempo de cada pedido" icon={<Timer />} className="lg:col-span-5" note={rangeName} help="Cada ponto é um pedido. Mais alto, mais lento. Clique em um para ver os passos, ou arraste para abrir um período. Em períodos longos o painel mostra uma parte dos pedidos e sempre os mais lentos."><Times minutes={Number(range)} /></Panel>
      <Panel title="Quando vêm" icon={<CalendarClock />} className="lg:col-span-4" note="7 dias" help="Mais forte, mais pedidos naquela hora. Clique para abrir a hora."><Heatmap measure="asked.all" onOpen={(from, to) => go(requests({ de: from, ate: to }))} /></Panel>
      <Panel title="Onde mais falha" icon={<Link2Off />} className="lg:col-span-3" note={rangeName} help="Sem o que robôs procuram e sem entradas recusadas.">
        {origins ? null : (problem && <Nothing title="Sem leitura">{problem}</Nothing>) || <Waiting />}
        {origins?.worst.length === 0 ? <Nothing title="Nenhuma falha">Todo endereço pedido deu a sua página.</Nothing> : null}
        {origins && origins.worst.length > 0 ? (
          <ul className="grid gap-0.5">
            {origins.worst.map(({
              host, path, cause, count,
            }) => (
              <li key={`${host}${path}${cause}`}><a href={requests({
                host, path, causa: cause,
              })} className="grid grid-cols-[1fr_auto] items-center gap-x-3 rounded-md px-1.5 py-1 text-foreground no-underline hover:bg-accent">
                <span className="truncate text-[13px]" title={`${host}${path}`}>{host === siteNames.site ? '' : <span className="text-muted-foreground">{host.split('.')[0]} </span>}{path}</span><strong className="text-[13px] tabular-nums">{whole(count)}</strong>
                <span className="text-xs text-muted-foreground">{causes[cause].name}</span>
              </a></li>
            ))}
          </ul>
        ) : null}
      </Panel>
    </Board>
  );
}

/** Who comes, from where, when, and what they did not get. Another period starts without numbers. */
export default function AccessSummary() {
  const [range] = useRange();
  return <Summary key={range} range={range} />;
}
