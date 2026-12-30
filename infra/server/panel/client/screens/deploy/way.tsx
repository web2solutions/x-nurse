import {
  useEffect, useRef, useState,
} from 'react';
import { ExternalLink, FileText } from 'lucide-react';
import { cn } from 'cn';
import type { PipelineView } from '../../../outside.ts';
import type { ReleaseEvent, ReleaseView } from '../../../release.ts';
import Lanes from '../../components/charts/lanes.tsx';
import Phases from '../../components/charts/phases.tsx';
import JobLog from '../../components/widgets/job-log.tsx';
import { JobState } from '../../components/widgets/state.tsx';
import { Button } from '../../kit.ts';
import { useAsk, useNow } from '../../live.ts';
import { translate } from '../../release-words.ts';
import { hrefOf } from '../../shell/route.ts';
import { Nothing, Waiting } from '../../shell/shells.tsx';
import { exact, spent, whole } from '../../words.ts';
import {
  stageWords, wayOf, type Task, type Way as WayView,
} from './model.ts';

const full = (commit: string | null | undefined): commit is string => /^[a-f\d]{40}$/u.test(commit ?? '');
/** One second at a time while something runs. Nothing moves when everything ended. */
function useSeconds(on: boolean): number {
  const now = useNow();
  const [passed, setPassed] = useState(0);
  const base = useRef({ now, at: performance.now() });
  if (base.current.now !== now) base.current = { now, at: performance.now() };
  useEffect(() => {
    if (!on) return undefined;
    const timer = setInterval(() => setPassed((value) => value + 1), 1000);
    return () => clearInterval(timer);
  }, [on]);
  return on && passed >= 0 ? base.current.now + (performance.now() - base.current.at) : now;
}
/** The jobs of a version. They are asked again only while the version is on its way. */
export function usePipeline(
  commit: string | null | undefined,
  moving: boolean,
): { value: PipelineView | null; problem: string | null; busy: boolean } {
  const now = useNow();
  const answer = useAsk<PipelineView>(full(commit) ? { kind: 'pipeline', commit } : null, moving ? Math.floor(now / 10_000) : 0);
  const kept = useRef<PipelineView | null>(null);
  if (answer.value) kept.current = answer.value;
  return { ...answer, value: kept.current?.commit === commit ? kept.current : null };
}
export function useWay({
  commit, former, release, event, moving,
}: {
  commit: string;
  former: string | null | undefined;
  release: ReleaseView;
  event: ReleaseEvent | undefined;
  moving: boolean
}): { way: WayView; now: number; problem: string | null; busy: boolean } {
  const { value: pipeline, problem, busy } = usePipeline(commit, moving);
  const { value: before } = usePipeline(former, false);
  const now = useSeconds(moving);
  return {
    way: wayOf({
      commit, pipeline, before, release, event, now,
    }),
    now,
    problem,
    busy: busy && pipeline === null,
  };
}

function Steps({
  task, release, event, now,
}: { task: Task; release: ReleaseView; event: ReleaseEvent | undefined; now: number }) {
  const running = release.running?.stages.some(({ at }) => at === task.from) ? release.running : null;
  const { value } = useAsk<{ steps: ReleaseView['steps'] }>(event && !running ? { kind: 'release-run', at: event.at, commit: event.commit } : null);
  const lines = (running ? release.steps : value?.steps ?? []).filter(
    ({ at }) => task.from !== null && at >= task.from - 500
      && (task.to === null || at <= task.to + 1500),
  );
  const pages = task.stage === 'trial' && task.state === 'running' ? running?.pages : null;
  return (
    <>
      <p className="text-[13px] text-muted-foreground">{stageWords[task.stage!][1]}</p>
      {pages ? <div className="grid gap-1.5 rounded-lg bg-muted/50 p-3 text-[13px]"><span className="flex justify-between"><span>Páginas prontas</span><strong className="tabular-nums">{whole(pages.done)} de {whole(pages.total)}</strong></span><span aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-muted"><i className="block h-full rounded-full bg-chart-1 transition-[width] duration-1000" style={{ width: `${(pages.done / Math.max(1, pages.total)) * 100}%` }} /></span></div> : null}
      {task.usual !== null && task.from !== null ? <p className="text-[13px]">{task.to === null ? 'Já leva' : 'Levou'} {spent((task.to ?? now) - task.from)}. Costuma levar {spent(task.usual)}.</p> : null}
      <ol aria-label="Registro desta etapa" className="grid gap-1 text-[13px]">
        {lines.map(({ at, text }, index) => <li key={`${at}${index}`} className="grid grid-cols-[auto_1fr] gap-3 rounded-lg bg-muted/40 px-3 py-2"><time className="text-xs text-muted-foreground tabular-nums">{exact(at).slice(-8)}</time><span className="[overflow-wrap:anywhere]">{translate(text)}</span></li>)}
      </ol>
      {event && task.state === 'bad' ? <p className="rounded-lg border border-bad/40 bg-bad/10 p-3 text-[13px]">{translate(event.text)}</p> : null}
      <Button asChild size="xs" variant="outline" className="w-fit"><a href={hrefOf('logs', { aba: 'linhas', de: 'release' })}><FileText aria-hidden="true" />Abrir o log do deploy</a></Button>
    </>
  );
}

function Inspector({
  task, release, event, now,
}: { task: Task; release: ReleaseView; event: ReleaseEvent | undefined; now: number }) {
  const { job } = task;
  return (
    <section aria-label={`Detalhe de ${task.name}`} aria-live="off" className="grid content-start gap-3 p-4">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1"><h3 className="text-[15px] font-semibold">{task.name}</h3><JobState state={task.state} />
        {task.from === null ? null : <span className="text-xs text-muted-foreground tabular-nums">{spent((task.to ?? now) - task.from)}</span>}
        {job ? <Button asChild size="xs" variant="outline" className="ml-auto"><a href={job.url} target="_blank" rel="noopener">GitHub<ExternalLink aria-hidden="true" /></a></Button> : null}</header>
      {task.stage ? <Steps task={task} release={release} event={event} now={now} /> : null}
      {job && job.steps.length > 0 ? (
        <ol aria-label="Passos do job" className="grid gap-px overflow-hidden rounded-lg border">
          {job.steps.map((step, index) => {
            const long = Math.max(1, ...job.steps.map(({ seconds }) => seconds ?? 0));
            return (
              <li key={`${step.name}${index}`} aria-current={step.state === 'running' ? 'step' : undefined} className={cn('relative flex items-center gap-2 px-3 py-1.5 text-[13px]', step.state === 'bad' && 'bg-bad/12', step.state === 'running' && 'bg-chart-1/10')}>
                <span aria-hidden="true" className="absolute inset-y-0 left-0 bg-foreground/5" style={{ width: `${((step.seconds ?? 0) / long) * 100}%` }} />
                <span className="relative flex min-w-0 flex-1 items-center gap-2"><JobState state={step.state} /><span className={cn('truncate', step.state === 'waiting' && 'text-muted-foreground')}>{step.name}</span></span>
                <span className="relative text-xs text-muted-foreground tabular-nums">{step.seconds === null ? '' : spent(step.seconds * 1000)}</span>
              </li>
            );
          })}
        </ol>
      ) : null}
      {job && (task.state === 'bad' || task.state === 'good') ? <JobLog key={job.id} job={job} /> : null}
      {job && task.state === 'running' ? <p className="text-xs text-muted-foreground">O GitHub entrega o log quando o job termina.</p> : null}
    </section>
  );
}

/** 040/FR-031: the whole way of one version: its parts, its jobs in time, and the one that is chosen. */
export default function Way({
  view: {
    way, now, problem, busy,
  }, release, event, tall = true,
}: { view: ReturnType<typeof useWay>; release: ReleaseView; event: ReleaseEvent | undefined; tall?: boolean }) {
  const [pinned, setPinned] = useState<string | null>(null);
  const { tasks } = way;
  // Without a choice it follows what matters: the failure, or what runs in the last part, or the end.
  const running = tasks.filter(({ state }) => state === 'running');
  const task = tasks.find(({ key }) => key === pinned) ?? tasks.find(({ state }) => state === 'bad') ?? running.at(-1)
    ?? tasks.findLast(({ state }) => state === 'good') ?? tasks[0];
  // Each part opens its own task: the one that fails or runs, or the first one.
  type Place = readonly [string, string | (() => void)];
  const places = Object.fromEntries(way.phases.flatMap(({ key, state }): readonly Place[] => {
    const own = tasks.filter(({ lane }) => lane === key);
    const first = own.find((each) => each.state === 'bad' || each.state === 'running') ?? own[0];
    if (first) return [[key, () => setPinned(first.key)]];
    if (key === 'code') return [[key, `https://github.com/web2solutions/x-nurse/commit/${way.commit}`]];
    return key === 'live' && state === 'good' ? [[key, 'https://x-coach.app']] : [];
  }));
  return (
    <div className={cn('flex min-w-0 flex-col', tall && 'min-h-0 flex-1')}>
      <div className="shrink-0 border-b px-3"><Phases phases={way.phases} now={now} places={places} /></div>
      <div className={cn('grid min-w-0', tall ? 'min-h-0 flex-1 lg:grid-cols-[minmax(0,1fr)_minmax(320px,38%)] lg:grid-rows-[minmax(0,1fr)]' : '2xl:grid-cols-[minmax(0,1fr)_minmax(320px,38%)]')}>
        <div className={cn('min-w-0 p-3 sm:px-4', tall && 'lg:overflow-auto')}>
          {problem ? <p className="mb-2 text-[13px] text-warn">Sem os jobs do GitHub: {problem}</p> : null}
          {busy ? <Waiting rows={3} /> : null}
          {tasks.length > 0 ? <Lanes tasks={tasks} now={now} chosen={task?.key ?? null} onChoose={setPinned} /> : <Nothing title="As etapas desta versão não foram registradas" />}
        </div>
        <div className={cn('min-w-0 border-t', tall ? 'lg:overflow-auto lg:border-t-0 lg:border-l' : '2xl:border-t-0 2xl:border-l')}>{task ? <Inspector key={task.key} task={task} release={release} event={event} now={now} /> : null}</div>
      </div>
    </div>
  );
}
