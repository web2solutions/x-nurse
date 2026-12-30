import { useState } from 'react';
import { ExternalLink, GitBranch } from 'lucide-react';
import { cn } from 'cn';
import { median } from 'd3-array';
import type { CiJob, CiRun } from '../../../outside.ts';
import Gantt from '../../components/charts/gantt.tsx';
import { useInvestigation } from '../../components/UI/navigation.ts';
import JobLog from '../../components/widgets/job-log.tsx';
import { JobState } from '../../components/widgets/state.tsx';
import { FacetMenu, SearchField } from '../../components/widgets/table.tsx';
import { Button } from '../../kit.ts';
import { AppliedFilters, searched, useFacets } from '../../components/widgets/applied.tsx';
import { useAsk, useLive, useNow } from '../../live.ts';
import { usePart } from '../../shell/route.ts';
import { Nothing, Split, Waiting } from '../../shell/shells.tsx';
import {
  spent, many, moment, percent,
} from '../../words.ts';
import { ci } from './words.ts';

function Run({ id, run }: { id: string; run: CiRun | undefined }) {
  const { ci: view } = useLive('ci');
  const now = useNow();
  const { value: jobs, problem, busy } = useAsk<CiJob[]>({ kind: 'ci-run', id }, view?.at ?? 0);
  const [chosen, setChosen] = useState<string | null>(null);
  const job = jobs?.find((each) => each.id === chosen) ?? jobs?.find(({ state }) => state === 'bad') ?? jobs?.find(({ state }) => state === 'running') ?? jobs?.[0];
  const long = run ? (run.endedAt ?? now) - run.at : null;
  const usual = run ? median((view?.runs ?? []).filter((each) => each.name === run.name && each.state === 'good' && each.endedAt !== null), (each) => each.endedAt! - each.at) : undefined;
  const started = (jobs ?? []).filter(({ startedAt }) => startedAt !== null);
  return (
    <article aria-label={run?.title ?? `Execução ${id}`} className="grid content-start gap-4 p-4">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <h2 className="basis-full text-lg leading-6 font-semibold">{run?.title ?? `Execução ${id}`}</h2>
        {run ? <><JobState state={run.state} /><span className="flex items-center gap-1 text-[13px]"><GitBranch aria-hidden="true" className="size-3.5" />{run.branch}</span><span className="text-[13px] text-muted-foreground">{run.name}, {moment(run.at)}, {spent(long!)}{usual && run.endedAt ? ` (${long! > usual ? '+' : ''}${percent(((long! - usual) / usual) * 100)} contra o normal)` : ''}</span>
          <Button asChild size="xs" variant="outline" className="ml-auto"><a href={run.url} target="_blank" rel="noopener">GitHub<ExternalLink aria-hidden="true" /></a></Button></> : null}
      </header>
      {problem ? <p className="text-[13px] text-warn">{problem}</p> : null}
      {busy && !jobs ? <Waiting /> : null}
      {started.length > 0 ? <section aria-label="Jobs no tempo"><h3 className="mb-2 text-sm font-medium">{many(started.length, 'job', 'jobs')} <span className="font-normal text-muted-foreground">· clique em um para ver os passos</span></h3><Gantt label="Jobs em paralelo no tempo" spans={started.map((each) => ({
        key: each.id, name: each.name, from: each.startedAt!, to: each.seconds === null ? now : each.startedAt! + each.seconds * 1000, tone: each.state === 'running' ? 'calm' : ci[each.state][1], running: each.state === 'running', on: each === job, onOpen: () => setChosen(each.id),
      }))} /></section> : null}
      {job ? (
        <section aria-label={`Passos de ${job.name}`} className="grid gap-2">
          <h3 className="flex items-center gap-3 text-sm font-medium">{job.name}<JobState state={job.state} /></h3>
          <ol className="grid gap-px overflow-hidden rounded-lg border">{job.steps.map((step, index) => <li key={`${step.name}${index}`} className={cn('flex items-center gap-3 px-3 py-1.5 text-[13px] odd:bg-muted/30', step.state === 'bad' && 'bg-bad/12')}><JobState state={step.state} /><span className="min-w-0 flex-1 truncate">{step.name}</span><span className="text-xs text-muted-foreground tabular-nums">{step.seconds === null ? '' : spent(step.seconds * 1000)}</span></li>)}</ol>
          {job.state === 'bad' ? <JobLog key={job.id} job={job} /> : null}
        </section>
      ) : null}
    </article>
  );
}

/** 040/FR-014: the runs of the CI. GitHub lets nobody show its own page inside another. */
export default function LoadCi() {
  const { ci: view } = useLive('ci');
  const investigation = useInvestigation();
  const now = useNow();
  const [text, setText] = usePart('procura');
  const [picked, setPicked] = useFacets();
  const states = picked.estado ?? [];
  const setStates = (next: readonly string[]) => setPicked('estado', next);
  const asked = investigation.target?.kind === 'ci-run' ? investigation.target.id : null;
  const wanted = text.trim().toLowerCase();
  const runs = (view?.runs ?? []).filter((run) => (states.length === 0 || states.includes(run.state)) && `${run.title} ${run.branch} ${run.name}`.toLowerCase().includes(wanted));
  const chosen = asked ?? runs[0]?.id ?? null;
  const longest = Math.max(1, ...runs.map((run) => (run.endedAt ?? now) - run.at));
  return (
    <Split
      wide
      label="Execuções do CI"
      open={asked !== null}
      onBack={investigation.close}
      list={(
        <>
          <div className="flex flex-wrap items-center gap-2 border-b p-3"><SearchField label="Título ou branch" value={text} onChange={setText} /><FacetMenu name="Estado" chosen={states} onChange={setStates} options={Object.entries(ci).map(([value, [name]]) => ({ value, name, count: view?.runs.filter(({ state }) => state === value).length }))} /></div>
          <AppliedFilters
            applied={[
              ...states.map((value) => ({ name: 'Estado', value: ci[value as keyof typeof ci]?.[0] ?? value, onClear: () => setStates(states.filter((each) => each !== value)) })),
              ...searched(text, () => setText('')),
            ]}
            note={`${runs.length} de ${view?.runs.length ?? 0}`}
          />
          {!view ? <Nothing title="O CI está sem leitura" /> : null}
          {view?.problem ? <p role="status" className="p-3 text-[13px] text-warn">{view.problem}</p> : null}
          {view && runs.length === 0 ? <Nothing title="Nenhuma execução assim" /> : null}
          <ul className="grid content-start gap-1 overflow-auto p-2">
            {runs.map((run) => (
              <li key={run.id}><button type="button" aria-pressed={run.id === chosen} onClick={() => investigation.open({ screen: 'carga', kind: 'ci-run', id: run.id })} className={cn('grid w-full cursor-pointer gap-1 rounded-lg p-2.5 text-left hover:bg-accent', run.id === chosen && 'bg-accent')}>
                <span className="flex items-start gap-2"><span className="line-clamp-2 min-w-0 flex-1 text-[13px] font-medium">{run.title}</span><JobState state={run.state} /></span>
                <span className="flex items-center gap-2 text-xs text-muted-foreground"><span className="truncate">{run.branch} · {run.name}</span><span className="ml-auto whitespace-nowrap">{moment(run.at)}</span></span>
                <span aria-hidden="true" className="flex items-center gap-2 text-[11px] text-muted-foreground"><span className="h-1 rounded-full bg-chart-1/70" style={{ width: `${(((run.endedAt ?? now) - run.at) / longest) * 75}%`, minWidth: 3 }} />{spent((run.endedAt ?? now) - run.at)}</span>
              </button></li>
            ))}
          </ul>
          {view ? <p className="mt-auto border-t px-4 py-2 text-xs text-muted-foreground">{view.key ? 'Atualiza a cada 10 segundos.' : 'Sem a chave do GitHub, atualiza a cada 2 minutos e meio, que é o limite dele.'}</p> : null}
        </>
      )}
    >
      {chosen === null ? <Nothing title="Nenhuma execução para mostrar" /> : <Run key={chosen} id={chosen} run={view?.runs.find(({ id }) => id === chosen)} />}
    </Split>
  );
}
