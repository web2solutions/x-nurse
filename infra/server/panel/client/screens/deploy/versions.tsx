import { useMemo } from 'react';
import { max } from 'd3-array';
import { scaleLinear, scaleTime } from 'd3-scale';
import { curveMonotoneX, line } from 'd3-shape';
import { Rocket } from 'lucide-react';
import { cn } from 'cn';
import type { SparkView } from '../../../history.ts';
import type { ReleaseEvent, ReleaseView } from '../../../release.ts';
import Stage from '../../components/charts/stage.tsx';
import { useInvestigation } from '../../components/UI/navigation.ts';
import { State } from '../../components/widgets/state.tsx';
import { useAsk, useNow } from '../../live.ts';
import { translate } from '../../release-words.ts';
import { Nothing, Split, Waiting } from '../../shell/shells.tsx';
import {
  dayOf, decimal, exact, moment, sameCommit, short, speed, spent, type Tone,
} from '../../words.ts';
import { Commits, useCommits } from './commits.tsx';
import Way, { useWay } from './way.tsx';

const minute = 60_000;
export function resultOf({ code, kind }: ReleaseEvent): readonly [string, Tone] {
  if (code === 0) return [kind === 'return' ? 'Voltou' : 'Entrou', 'good'];
  return code === 4 ? ['Fora do ar', 'bad'] : ['Não entrou', 'bad'];
}

/** Every release in time: how often they come, how long each took, and which failed. */
function Pace({ history, chosen, onChoose }: {
  history: readonly ReleaseEvent[];
  chosen: number | null;
  onChoose: (event: ReleaseEvent) => void
}) {
  const now = useNow();
  return (
    <div className="h-28 shrink-0 border-b px-3 py-1"><Stage label="Deploys no tempo" least={100}>
      {({ width, height, tip }) => {
        const x = scaleTime([Math.min(...history.map(({ at }) => at)), now], [40, width - 14]);
        const y = scaleLinear([0, max(history, ({ seconds }) => seconds) ?? 1], [height - 20, 12]).nice(2);
        return (
          <svg width={width} height={height}>
            {y.ticks(2).map((tick) => <g key={tick}><line x1={40} x2={width - 8} y1={y(tick)} y2={y(tick)} stroke="var(--border)" /><text x={34} y={y(tick) + 3} textAnchor="end" className="fill-muted-foreground text-[10px]">{tick < 60 ? `${tick} s` : `${decimal(tick / 60)} m`}</text></g>)}
            {x.ticks(4).map((tick) => <text key={+tick} x={x(tick)} y={height - 4} textAnchor="middle" className="fill-muted-foreground text-[10px]">{dayOf(+tick)}</text>)}
            {history.map((event) => {
              const [words, tone] = resultOf(event);
              const color = tone === 'good' ? 'var(--good)' : 'var(--bad)';
              return <g key={event.at} transform={`translate(${x(event.at)} 0)`} className="cursor-pointer" onClick={() => onChoose(event)} onPointerMove={(pointer) => tip.show(pointer, <><strong>{short(event.commit)}</strong> {words.toLowerCase()}<br />{moment(event.at)}, {spent(event.seconds * 1000)}</>)} onPointerLeave={tip.hide}><line y1={y(0)} y2={y(event.seconds)} stroke={color} strokeOpacity={0.5} strokeWidth={2} /><circle cy={y(event.seconds)} r={event.at === chosen ? 6.5 : 4.5} fill={color} stroke="var(--background)" strokeWidth={2} /></g>;
            })}
          </svg>
        );
      }}
    </Stage></div>
  );
}

const long = 15 * minute;
/** What the visitor felt, a quarter of an hour before and after the change. */
function Effect({ at }: { at: number }) {
  const now = useNow();
  const swap = Math.floor(at / minute) * minute;
  const ready = now >= swap + 3 * minute;
  const end = Math.min(swap + long, Math.floor(now / minute) * minute);
  const { value } = useAsk<Record<string, SparkView>>(ready ? {
    kind: 'sparks', keys: ['asked.p95', 'asked.failed', 'cpu'], from: swap - long, to: end,
  } : null);
  const rows = [['95% respondem em', 'asked.p95', speed], ['Falhas por minuto', 'asked.failed', (each: number) => decimal(each)], ['CPU', 'cpu', (each: number) => `${decimal(each)}%`]] as const;
  if (!ready) return <p className="text-[13px] text-muted-foreground">A comparação aparece 3 minutos depois da troca.</p>;
  if (!value) return <Waiting rows={2} />;
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      {rows.map(([name, key, format]) => {
        const points = value[key]?.points ?? [];
        const mean = (list: typeof points) => (list.length === 0
          ? null
          : list.reduce((sum, [, each]) => sum + each, 0) / list.length);
        const [one, other] = [
          mean(points.filter(([time]) => time < swap)),
          mean(points.filter(([time]) => time > swap)),
        ];
        const worse = one !== null && other !== null && other > one * 1.2 && other - one > 0.05;
        return (
          <section key={key} aria-label={name} className="rounded-xl bg-card p-3 ring-1 ring-foreground/10">
            <h4 className="text-xs text-muted-foreground">{name}</h4>
            <p className="flex items-baseline gap-2 text-base font-medium tabular-nums"><span className="text-muted-foreground">{one === null ? '—' : format(one)}</span>→<span className={worse ? 'text-warn' : 'text-good'}>{other === null ? '—' : format(other)}</span></p>
            <div className="h-16"><Stage label={`${name}, antes e depois`} least={60}>{({ width, height }) => {
              const x = scaleLinear([swap - long, Math.max(end, swap + minute)], [0, width]);
              const y = scaleLinear([0, (max(points, ([, each]) => each) || 1) * 1.1], [height - 2, 4]);
              return <svg width={width} height={height}><rect x={x(swap)} width={Math.max(0, width - x(swap))} height={height} fill={worse ? 'var(--warn)' : 'var(--good)'} opacity={0.08} /><line x1={x(swap)} x2={x(swap)} y2={height} stroke="var(--foreground)" strokeDasharray="2 3" /><path d={line<[number, number]>().x(([time]) => x(time)).y(([, each]) => y(each)).curve(curveMonotoneX)(points) ?? ''} fill="none" stroke="var(--chart-1)" strokeWidth={1.75} /></svg>;
            }}</Stage></div>
          </section>
        );
      })}
    </div>
  );
}

function Detail({ event, former, release }: { event: ReleaseEvent; former: string | undefined; release: ReleaseView }) {
  const view = useWay({
    commit: event.commit, former, release: { ...release, running: null }, event, moving: false,
  });
  const commits = useCommits(former, event.commit);
  const [words, tone] = resultOf(event);
  return (
    <article aria-label={`Versão ${short(event.commit)}`} className="grid content-start">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b p-4">
        <h2 className="text-lg font-semibold">{event.kind === 'return' ? 'Volta para' : 'Versão'} <a href={`https://github.com/web2solutions/x-nurse/commit/${event.commit}`} target="_blank" rel="noopener"><code className="text-base">{short(event.commit)}</code></a></h2>
        <State tone={tone}>{words}</State><span className="text-[13px] text-muted-foreground" title={exact(event.at)}>{moment(event.at)}, {spent(event.seconds * 1000)} no servidor</span>
        <p className={cn('basis-full text-[13px]', tone === 'bad' && 'text-bad')}>{translate(event.text)}</p>
      </header>
      <Way view={view} release={{ ...release, running: null }} event={event} tall={false} />
      <div className="grid gap-5 border-t p-4">
        {event.code === 0 ? <section aria-label="Efeito da versão"><h3 className="mb-2 text-sm font-medium">O que o visitante sentiu <span className="font-normal text-muted-foreground">· 15 min antes e depois da troca</span></h3><Effect at={event.at} /></section> : null}
        <section aria-label="O que entrou"><h3 className="mb-2 text-sm font-medium">O que mudou no código</h3><Commits found={commits.value} problem={commits.problem} busy={commits.busy} none={former ? 'Nenhum código mudou.' : 'Não há versão antes desta para comparar.'} /></section>
      </div>
    </article>
  );
}

function Kept({ at, commit, release }: { at: number; commit: string | null; release: ReleaseView }) {
  const { value, problem, busy } = useAsk<{ entry: ReleaseEvent }>({ kind: 'release-run', at, commit });
  if (value) return <Detail event={value.entry} former={undefined} release={release} />;
  return busy ? <div className="p-4"><Waiting rows={5} /></div> : <Nothing title="Esta execução não está mais no histórico">{problem}</Nothing>;
}

export default function Versions({ release, asked }: {
  release: ReleaseView;
  asked: { at: number | null; commit: string | null } | null
}) {
  const investigation = useInvestigation();
  const { history } = release;
  // The version before each one is the last that worked.
  const former = useMemo(() => new Map(history.map((event, index) => [
    event.at,
    history.slice(index + 1)
      .find(({ code, commit }) => code === 0 && commit !== event.commit)?.commit])), [history]);
  const event = asked
    ? history.find(({ at }) => at === asked.at) ?? history.find(({ commit }) => sameCommit(commit, asked.commit))
    : history[0];
  const open = ({ at, commit }: ReleaseEvent) => investigation.open({
    screen: 'deploy', kind: 'release', at, commit,
  });
  if (history.length === 0 && !asked) return <Nothing icon={<Rocket />} title="Nenhum deploy ainda" />;
  return (
    <Split
      label="Versões"
      open={asked !== null}
      onBack={investigation.close}
      list={(
        <>
          {history.length > 0 ? <Pace history={history} chosen={event?.at ?? null} onChoose={open} /> : null}
          <ul id="releases" aria-label="Versões anteriores" className="grid min-h-0 flex-1 content-start gap-1 overflow-auto p-2">
            {history.map((each) => {
              const [words, tone] = resultOf(each);
              return (
                <li key={each.at}><button type="button" aria-pressed={each === event} onClick={() => open(each)} className={cn('grid w-full cursor-pointer gap-0.5 rounded-lg p-2.5 text-left hover:bg-accent', each === event && 'bg-accent')}>
                  <span className="flex items-center gap-2 text-[13px]"><code>{short(each.commit)}</code>{each.commit === release.current && each.code === 0 ? <span className="rounded bg-good/15 px-1.5 text-[11px] text-good">no ar</span> : null}<span className="ml-auto"><State tone={tone}>{words}</State></span></span>
                  <span className="truncate text-xs text-muted-foreground">{moment(each.at)} · {spent(each.seconds * 1000)}</span>
                </button></li>
              );
            })}
          </ul>
        </>
      )}
    >
      {(event && <Detail key={event.at} event={event} former={former.get(event.at)} release={release} />)
        || (asked?.at ? <Kept at={asked.at} commit={asked.commit} release={release} /> : <Nothing icon={<Rocket />} title="Esta versão não está no histórico">Escolha uma na lista.</Nothing>)}
    </Split>
  );
}
