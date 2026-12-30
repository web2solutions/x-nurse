import {
  Activity, FlaskConical, Gauge, History as Past, Timer, TrendingUp, Users, Zap,
} from 'lucide-react';
import { cn } from 'cn';
import { loadProblems } from '../../../advice.ts';
import type { Snapshot } from '../../../metrics.ts';
import type { LoadRun } from '../../../views.ts';
import Capacity from '../../components/charts/capacity.tsx';
import { useInvestigation } from '../../components/UI/navigation.ts';
import { DeedButton } from '../../components/widgets/menu.tsx';
import { State } from '../../components/widgets/state.tsx';
import { DataTable } from '../../components/widgets/table.tsx';
import { Cores } from '../../components/drawings/rack.tsx';
import { deeds } from '../../deeds.ts';
import { Button } from '../../kit.ts';
import { useAsk, useLive, useNow } from '../../live.ts';
import { hrefOf } from '../../shell/route.ts';
import {
  Board, Nothing, Panel, Waiting,
} from '../../shell/shells.tsx';
import {
  decimal, lasting, moment, percent, speed, whole,
} from '../../words.ts';
import { ends, heldOf, pace } from './words.ts';

function Steps({ run }: { run: LoadRun }) {
  return (
    <DataTable
      name="degraus"
      label="Números de cada degrau"
      rows={run.steps}
      keyOf={({ visitors }) => String(visitors)}
      columns={[
        {
          key: 'visitors', name: 'Visitantes', value: ({ visitors }) => visitors, cell: ({ visitors }) => <strong className="tabular-nums">{whole(visitors)}</strong>,
        },
        {
          key: 'result', name: 'Resultado', value: ({ held }) => (held ? 'Aguentou' : 'Não aguentou'), cell: ({ held }) => <State tone={held ? 'good' : 'bad'}>{held ? 'Aguentou' : 'Não aguentou'}</State>,
        },
        {
          key: 'slow', name: '95% em até', value: ({ slowMs }) => slowMs, cell: ({ slowMs }) => speed(slowMs),
        },
        {
          key: 'half', name: 'Metade em até', from: 'md', value: ({ halfMs }) => halfMs, cell: ({ halfMs }) => speed(halfMs),
        },
        {
          key: 'site', name: 'Site', from: 'lg', value: ({ parts }) => parts.site, cell: ({ parts }) => speed(parts.site),
        },
        {
          key: 'app', name: 'App', from: 'lg', value: ({ parts }) => parts.app, cell: ({ parts }) => speed(parts.app),
        },
        {
          key: 'api', name: 'API', from: 'lg', value: ({ parts }) => parts.api, cell: ({ parts }) => speed(parts.api),
        },
        {
          key: 'pace', name: 'Pedidos por s', from: 'md', right: true, value: pace, cell: (step) => decimal(pace(step)),
        },
        {
          key: 'failed', name: 'Falhas', right: true, value: ({ failed }) => failed, cell: ({ failed }) => <span className={failed > 0 ? 'text-bad' : undefined}>{whole(failed)}</span>,
        },
        {
          key: 'cpu', name: 'CPU', right: true, from: 'sm', value: ({ cpuPercent }) => cpuPercent, cell: ({ cpuPercent }) => percent(cpuPercent),
        },
        {
          key: 'memory', name: 'Memória', right: true, from: 'lg', value: ({ memoryPercent }) => memoryPercent, cell: ({ memoryPercent }) => percent(memoryPercent),
        },
      ]}
      empty={<Nothing title="Nenhum degrau terminou ainda" />}
    />
  );
}

/** What the test does now: its step, its time, and what the server feels. */
function Now({ run }: { run: LoadRun }) {
  const now = useNow();
  const { host } = useLive('host');
  const plan: number[] = [];
  for (let visitors = 5; visitors < run.visitors; visitors *= 2) plan.push(visitors);
  plan.push(run.visitors);
  const at = Math.min(plan.length - 1, run.steps.length);
  const passed = now - run.at - run.steps.reduce((sum, { seconds }) => sum + seconds * 1000, 0);
  const share = Math.max(0, Math.min(1, passed / (run.seconds * 1000)));
  return (
    <Panel title="Acontecendo agora" icon={<Zap />} className="lg:col-span-12" note={`começou há ${lasting(now - run.at)}`} tools={<DeedButton deed={deeds.loadStop} variant="destructive" />}>
      <div className="grid items-center gap-5 lg:grid-cols-[1fr_minmax(260px,360px)]">
        <ol aria-label="Degraus do teste" className="flex items-end gap-2">
          {plan.map((visitors, index) => (
            <li key={visitors} aria-current={index === at ? 'step' : undefined} className="grid min-w-0 flex-1 justify-items-center gap-1 text-xs">
              <span className="flex h-20 w-full items-end overflow-hidden rounded-md bg-muted"><span className={cn('w-full rounded-md', (index < at && (run.steps[index]!.held ? 'bg-good/60' : 'bg-bad/60')) || (index === at && 'bg-primary'))} style={{ height: `${(index < at ? 1 : Number(index === at) * share) * (20 + (index / Math.max(1, plan.length - 1)) * 80)}%` }} /></span>
              <strong className="tabular-nums">{whole(visitors)}</strong>
            </li>
          ))}
        </ol>
        <div><p className="mb-2 text-[13px]"><strong className="text-xl">{whole(plan[at]!)}</strong> visitantes de mentira · faltam {lasting(Math.max(0, run.seconds * 1000 - passed))} deste degrau</p><Cores cpus={host?.cpus} /></div>
      </div>
    </Panel>
  );
}

export default function LoadCapacity() {
  const { load } = useLive('load');
  const investigation = useInvestigation();
  const chosen = investigation.target?.kind === 'load' ? investigation.target.at : null;
  const { value: asked, problem: lost, busy } = useAsk<LoadRun>(chosen === null ? null : { kind: 'load-run', at: chosen });
  if (!load && chosen === null) return <div className="grid flex-1 place-items-center"><Nothing title="Os testes de carga estão sem leitura"><span className="flex flex-wrap justify-center gap-2"><Button asChild size="sm" variant="outline"><a href={hrefOf('carga', { aba: 'novo' })}>Novo teste</a></Button><Button asChild size="sm" variant="outline"><a href={hrefOf('carga', { aba: 'ci' })}>Ver o CI</a></Button></span></Nothing></div>;
  const history = load?.history ?? [];
  const run = chosen === null ? history.find(({ steps }) => steps.length > 0) ?? null : asked;
  const former = run ? history.find(({ at, steps }) => at < run.at && steps.length > 0) ?? null : null;
  const [problem] = run ? loadProblems({ load: { now: null, history: [run] } } as unknown as Snapshot) : [];
  const [held, before] = [heldOf(run), heldOf(former)];
  const last = run?.steps.at(-1);
  const facts = run && last ? [
    {
      name: 'Aguenta', Icon: Users, value: held ? whole(held.visitors) : 'nenhum', note: before && held ? `antes ${whole(before.visitors)}` : 'visitantes juntos',
    },
    {
      name: 'Ritmo no maior', Icon: Activity, value: held ? `${decimal(pace(held))}/s` : '—', note: 'pedidos',
    },
    {
      name: '95% em até', Icon: Timer, value: held ? speed(held.slowMs) : '—', note: before ? `antes ${speed(before.slowMs)}` : 'no maior que aguentou',
    },
    {
      name: 'CPU no último', Icon: Gauge, value: percent(last.cpuPercent), note: `${percent(last.ownPercent)} era do teste`,
    },
  ] : [];
  return (
    <Board className={load?.now ? 'lg:grid-rows-[auto_minmax(300px,3fr)_minmax(200px,2fr)]' : 'lg:grid-rows-[minmax(320px,3fr)_minmax(220px,2fr)]'}>
      {load?.now ? <Now run={load.now} /> : null}
      <Panel title="Quantos visitantes aguenta" icon={<TrendingUp />} className="lg:col-span-8" note={run ? `teste de ${moment(run.at)}` : undefined} help="Linha grossa: 95% das respostas chegam até esse tempo. Linha fina: metade delas. Barras: processador. Tracejada: o teste anterior. Acima da linha vermelha o visitante desiste." tools={run?.end ? <State tone={ends[run.end][1]}>{ends[run.end][0]}</State> : null}>
        {run && run.steps.length > 0 ? <Capacity label="Tempo de resposta por número de visitantes" run={run} former={former} /> : null}
        {!run ? ((chosen !== null && busy && <Waiting />) || <Nothing icon={<FlaskConical />} title={chosen === null ? 'Nenhum teste ainda' : 'Este teste não está mais no histórico'}>{lost ?? 'Um teste mostra quantas pessoas cabem ao mesmo tempo, e o que limita.'}{chosen === null ? <><br /><Button asChild size="sm" className="mt-3"><a href={hrefOf('carga', { aba: 'novo' })}>Começar um teste</a></Button></> : null}</Nothing>) : null}
      </Panel>
      <Panel title="O que limita" icon={<Gauge />} className="lg:col-span-4">
        {run ? (
          <div className="grid gap-3">
            {problem ? <section className="rounded-lg border border-warn/40 bg-warn/8 p-3 text-[13px]"><strong className="block">{problem.text}</strong><p className="mt-1 text-muted-foreground">{problem.fix}</p></section> : <p className="rounded-lg border border-good/40 bg-good/8 p-3 text-[13px]"><strong>Nada limitou.</strong> O servidor aguentou todos os degraus. Teste com mais visitantes para achar o limite.</p>}
            <dl className="grid grid-cols-2 gap-2">{facts.map(({
              name, Icon, value, note,
            }) => <div key={name} className="rounded-lg bg-muted/50 p-2.5"><dt className="flex items-center gap-1.5 text-xs"><Icon aria-hidden="true" className="size-3.5" />{name}</dt><dd className="text-xl tabular-nums">{value}</dd><dd className="text-xs font-normal text-muted-foreground">{note}</dd></div>)}</dl>
          </div>
        ) : <Nothing title="Sem teste para explicar" />}
      </Panel>
      <Panel title="Cada degrau" icon={<Activity />} flush className="max-lg:min-h-80 lg:col-span-7"><div className="flex h-full min-h-0 flex-col">{run ? <Steps run={run} /> : <Nothing title="Sem números ainda" />}</div></Panel>
      <Panel title="Testes" icon={<Past />} className="lg:col-span-5" tools={<Button asChild size="xs" variant="ghost"><a href={hrefOf('carga', { aba: 'novo' })}>Novo teste</a></Button>}>
        {history.length === 0 ? <Nothing title="Nenhum ainda" /> : (
          <ul id="load-history" aria-label="Testes anteriores" className="grid gap-1">
            {history.map((each) => {
              const best = heldOf(each);
              const most = Math.max(...history.map((one) => heldOf(one)?.visitors ?? 0), 1);
              return (
                <li key={each.at}><button type="button" aria-pressed={each.at === run?.at} onClick={() => investigation.open({ screen: 'carga', kind: 'load', at: each.at })} className={cn('grid w-full cursor-pointer grid-cols-[6.5rem_1fr_auto] items-center gap-3 rounded-md px-2 py-1.5 text-left text-[13px] hover:bg-accent', each.at === run?.at && 'bg-accent')}>
                  <span className="text-xs text-muted-foreground tabular-nums">{moment(each.at)}</span>
                  <span className="flex items-center gap-2"><span aria-hidden="true" className="h-2 rounded-full bg-chart-1" style={{ width: `${((best?.visitors ?? 0) / most) * 70}%`, minWidth: 3 }} /><strong className="tabular-nums">{best ? whole(best.visitors) : '0'}</strong></span>
                  <span className="flex items-center gap-2">{each.end ? <State tone={ends[each.end][1]}>{ends[each.end][0]}</State> : null}<span className="text-xs text-muted-foreground">{each.job ? 'CI' : 'painel'}</span></span>
                </button></li>
              );
            })}
          </ul>
        )}
      </Panel>
    </Board>
  );
}
