import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams } from 'react-router';
import {
  Check, Plus, Share2, Timer, Trophy,
} from 'lucide-react';
import {
  trainingSetKinds, type CatalogEntryView, type Routine, type SetInput, type TrainingSession,
} from '@x-nurse/contracts';
import {
  Badge, Button, Card, PageHeader, cn,
} from '@x-nurse/ui';
import { api } from '../../api';
import { Skeleton } from '../../skeletons';
import { kg, useToken } from '../training-hooks';
import {
  Chips, Figure, Picker, Stepper, clock, nameKey, reps, useCatalog, LoadFailed,
  recordText,
} from './kit';
import { say, spoken, spokenTree } from '../../say';

type Line = Routine['days'][number]['lines'][number];

const kindLabels: Record<(typeof trainingSetKinds)[number], string> = spoken({
  work: 'Trabalho',
  'warm-up': 'Aquecimento',
  drop: 'Drop',
  failure: 'Falha',
});
const rpeOptions = [6, 7, 8, 9, 10].map((id) => ({ id, name: String(id) }));
const supersetOptions = spokenTree([
  { id: '', name: 'Sem bi-set' }, { id: 'A', name: 'A' }, { id: 'B', name: 'B' }, { id: 'C', name: 'C' },
]);

/** Seconds since a moment, ticking twice a second while the moment is set. */
function useElapsed(startedAt: number | null): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (startedAt === null) return undefined;
    const tick = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(tick);
  }, [startedAt]);
  return startedAt === null ? 0 : Math.max(0, Math.round((now - startedAt) / 1000));
}

/** The plates of a barbell load from the member's own bar; shown and stored (007/FR-007). */
function usePlates(load: number, barbell: boolean) {
  const token = useToken();
  return useQuery({
    queryKey: ['training-plates', token, load],
    queryFn: () => api.trainingPlates(token, load),
    enabled: barbell && load > 0,
  });
}

function Plates({ load }: { load: number }) {
  const plates = usePlates(load, true);
  if (load <= 0 || plates.isPending) return null;
  if (plates.data === null || plates.data === undefined) {
    return <p role="alert" className="text-xs text-muted">{say('Carga indisponível com a sua barra e anilhas.')}</p>;
  }
  return (
    <p className="text-xs text-muted" data-testid="plates">
      {say('Barra')} {kg(plates.data.barKg)} {say('+ anilhas:')} {plates.data.platesKg.map((plate) => kg(plate)).join(' + ') || 'nenhuma'}
      {plates.data.remainderKg > 0 ? `${say(' · restam ')}${kg(plates.data.remainderKg)}` : ''}
    </p>
  );
}

/** One exercise of the day: its planned sets, each confirmed with one tap (016/FR-012). */
function PlannedExercise({
  line, entry, logged, step, bar, busy, onLog,
}: {
  line: Line;
  entry: CatalogEntryView | undefined;
  logged: TrainingSession['sets'];
  step: number;
  bar: number;
  busy: boolean;
  onLog: (input: SetInput, rest: number | null) => void;
}) {
  const token = useToken();
  const previous = useQuery({
    queryKey: ['training-previous', token, line.exerciseName],
    queryFn: () => api.previousSet(token, line.exerciseName),
  });
  const done = logged.filter((set) => set.kind !== 'warm-up');
  const start = line.targetLoadKg ?? previous.data?.loadKg ?? (entry?.equipment === 'barbell' ? bar : 0);
  const [load, setLoad] = useState<number | null>(null);
  const [count, setCount] = useState<number | null>(null);
  const [rpe, setRpe] = useState<number | null>(null);
  const shownLoad = load ?? done.at(-1)?.loadKg ?? start;
  const shownReps = count ?? line.repHigh;
  const plates = usePlates(shownLoad, entry?.equipment === 'barbell');
  const finished = done.length >= line.setCount;
  return (
    <Card className={cn('p-4', finished && 'border-success/50')} data-testid={`planned-${line.id}`}>
      <div className="grid gap-4 sm:grid-cols-[8rem_1fr]">
        <Figure entry={entry} className="h-32 w-32" />
        <div className="min-w-0 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg font-semibold">{line.exerciseName}</h3>
            <Badge variant="outline">{line.setCount} × {reps(line.repLow, line.repHigh)}</Badge>
            {line.restSeconds !== null ? <Badge variant="outline">{say('descanso')} {clock(line.restSeconds)}</Badge> : null}
            {line.targetLoadKg !== null ? <Badge variant="info">{say('alvo')} {kg(line.targetLoadKg)}</Badge> : null}
          </div>
          {previous.data ? (
            <p className="text-xs text-muted" data-testid={`previous-${line.id}`}>{say('Na última vez:')} {kg(previous.data.loadKg)} × {previous.data.reps}</p>
          ) : null}
          <ol className="flex flex-wrap gap-2" aria-label={say('Séries planejadas')}>
            {Array.from({ length: line.setCount }, (_, at) => {
              const set = done[at];
              return (
                <li key={at} className={cn('rounded-lg border px-3 py-1.5 font-mono text-sm tabular-nums', set ? 'border-success/60 bg-success/10' : 'border-border text-muted')} data-testid={`planned-${line.id}-set-${at + 1}`}>
                  {set ? <><Check className="mr-1 inline size-3.5" aria-hidden />{kg(set.loadKg)} × {set.reps}</> : `${say('Série ')}${at + 1}`}
                </li>
              );
            })}
          </ol>
          {finished ? <p className="text-sm font-medium text-success-text">{say('Exercício concluído.')}</p> : (
            <div className="flex flex-wrap items-end gap-4">
              <Stepper label={say('Carga')} value={shownLoad} step={step} min={0} max={1000} format={kg} onChange={setLoad} testId={`load-${line.id}`} />
              <Stepper label={say('Repetições')} value={shownReps} min={1} max={100} onChange={setCount} testId={`reps-${line.id}`} />
              <div className="space-y-1">
                <span className="text-xs text-muted">{say('Esforço (RPE)')}</span>
                <Chips label={say('Esforço (RPE)')} testId={`rpe-${line.id}`} options={rpeOptions} value={rpe} onChange={(value) => setRpe(rpe === value ? null : value)} />
              </div>
              <Button
                size="lg"
                data-testid={`done-${line.id}`}
                disabled={busy || plates.isFetching}
                onClick={() => {
                  onLog({
                    exerciseName: line.exerciseName,
                    loadKg: shownLoad,
                    reps: shownReps,
                    kind: 'work',
                    ...(rpe !== null ? { rpe } : {}),
                    ...(plates.data ? { plates: plates.data } : {}),
                  }, line.restSeconds);
                  setRpe(null);
                }}
              >
                <Check /> {say('Concluir série')} {done.length + 1}
              </Button>
            </div>
          )}
          {entry?.equipment === 'barbell' && !finished ? <Plates load={shownLoad} /> : null}
        </div>
      </div>
    </Card>
  );
}

/** Any extra set, by taps: exercise from the catalog, steppers, and chips (007/FR-003). */
function ExtraSet({
  step, bar, busy, failed, onLog,
}: {
  step: number;
  bar: number;
  busy: boolean;
  failed: boolean;
  onLog: (input: SetInput, done: () => void) => void;
}) {
  const token = useToken();
  const [picking, setPicking] = useState(false);
  const [entry, setEntry] = useState<CatalogEntryView | null>(null);
  const [load, setLoad] = useState<number | null>(null);
  const [count, setCount] = useState(8);
  const [kind, setKind] = useState<SetInput['kind']>('work');
  const [rpe, setRpe] = useState<number | null>(null);
  const [superset, setSuperset] = useState('');
  const [restStart, setRestStart] = useState<number | null>(null);
  const [rest, setRest] = useState<number | null>(null);
  const elapsed = useElapsed(restStart);
  const previous = useQuery({
    queryKey: ['training-previous', token, entry?.name],
    queryFn: () => api.previousSet(token, entry!.name),
    enabled: entry !== null,
  });
  const shownLoad = load ?? previous.data?.loadKg ?? (entry?.equipment === 'barbell' ? bar : 0);
  const plates = usePlates(shownLoad, entry?.equipment === 'barbell');
  return (
    <Card className="space-y-4 p-4" data-testid="extra-set">
      <h2 className="font-semibold">{say('Registrar outra série')}</h2>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="outline" data-testid="set-exercise" onClick={() => setPicking(true)}>
          <Plus /> {entry ? say('Trocar exercício') : say('Escolher exercício')}
        </Button>
        {entry ? (
          <span className="flex items-center gap-2" data-testid="set-exercise-chosen">
            <Figure entry={entry} className="h-12 w-12" still />
            <span className="font-medium">{entry.name}</span>
          </span>
        ) : null}
      </div>
      {previous.data ? (
        <p className="text-xs text-muted" data-testid="previous-set">
          {say('Última vez (histórico):')} {kg(previous.data.loadKg)} × {previous.data.reps}
          {' '}({kindLabels[previous.data.kind]})
        </p>
      ) : null}
      <div className="flex flex-wrap items-end gap-4">
        <div className="flex items-end gap-1">
          <Button variant="ghost" size="sm" data-testid="set-load-minus10" disabled={shownLoad < 10} onClick={() => setLoad(Math.max(0, shownLoad - 10))}>−10</Button>
          <Stepper label={say('Carga')} value={shownLoad} step={step} min={0} max={1000} format={kg} onChange={setLoad} testId="set-load" />
          <Button variant="ghost" size="sm" data-testid="set-load-plus10" disabled={shownLoad > 990} onClick={() => setLoad(Math.min(1000, shownLoad + 10))}>+10</Button>
        </div>
        <Stepper label={say('Repetições')} value={count} min={1} max={100} onChange={setCount} testId="set-reps" />
      </div>
      {entry?.equipment === 'barbell' ? <Plates load={shownLoad} /> : null}
      <div className="grid gap-3 md:grid-cols-3">
        <div className="space-y-1"><span className="text-xs text-muted">{say('Tipo')}</span><Chips label={say('Tipo de série')} testId="set-kind" options={trainingSetKinds.map((id) => ({ id, name: kindLabels[id] }))} value={kind} onChange={setKind} /></div>
        <div className="space-y-1"><span className="text-xs text-muted">{say('Esforço (RPE)')}</span><Chips label={say('Esforço (RPE)')} testId="set-rpe" options={rpeOptions} value={rpe} onChange={(value) => setRpe(rpe === value ? null : value)} /></div>
        <div className="space-y-1"><span className="text-xs text-muted">{say('Bi-set')}</span><Chips label={say('Bi-set')} testId="set-superset" options={supersetOptions} value={superset} onChange={setSuperset} /></div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {restStart === null ? (
          <Button variant="outline" size="sm" data-testid="rest-start" onClick={() => { setRestStart(Date.now()); setRest(null); }}>
            <Timer /> {say('Iniciar descanso')}
          </Button>
        ) : (
          <span className="flex items-center gap-2">
            <span className="font-mono text-sm tabular-nums" data-testid="rest-elapsed">{elapsed}s</span>
            <Button variant="outline" size="sm" data-testid="rest-stop" onClick={() => { setRest(elapsed); setRestStart(null); }}>{say('Parar')}</Button>
          </span>
        )}
        <span className="text-sm text-muted">{say('Descanso:')} <output data-testid="set-rest" className="font-mono tabular-nums">{rest === null ? '—' : `${rest}s`}</output></span>
      </div>
      <Button
        data-testid="log-set"
        disabled={!entry || busy || plates.isFetching}
        onClick={() => {
          if (!entry) return;
          onLog({
            exerciseName: entry.name,
            loadKg: shownLoad,
            reps: count,
            kind,
            ...(rpe !== null ? { rpe } : {}),
            ...(rest !== null ? { restSeconds: rest } : {}),
            ...(superset !== '' ? { supersetGroup: superset } : {}),
            ...(plates.data ? { plates: plates.data } : {}),
          }, () => { setRest(null); setRpe(null); setLoad(shownLoad); });
        }}
      >
        {say('Registrar série')}
      </Button>
      {failed ? <p role="alert" className="text-sm text-danger">{say('Série recusada. Revise os valores.')}</p> : null}
      <Picker
        open={picking}
        onClose={() => setPicking(false)}
        onPick={(picked) => { setEntry(picked); setLoad(null); }}
      />
    </Card>
  );
}

/**
 * The live session (016/FR-012, FR-013; 007/FR-003, FR-006, FR-007): the day of the plan opens with
 * its exercises and planned sets, each confirmed with a tap; the rest timer starts on its own.
 */
export function TrainingSessionPage() {
  const token = useToken();
  const { id = '' } = useParams();
  const queryClient = useQueryClient();
  const { byName } = useCatalog(token);
  const session = useQuery({ queryKey: ['training-session', token, id], queryFn: () => api.trainingSession(token, id) });
  const { data } = session;
  const routine = useQuery({
    queryKey: ['training-routine', token, data?.routineId],
    queryFn: () => api.trainingRoutine(token, data!.routineId!),
    enabled: Boolean(data?.routineId && data.routineDayId),
  });
  const preferences = useQuery({ queryKey: ['training-preferences', token], queryFn: () => api.trainingPreferences(token) });
  const [restFor, setRestFor] = useState<{ startedAt: number; seconds: number } | null>(null);
  const restElapsed = useElapsed(restFor?.startedAt ?? null);
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['training-session', token, id] });
  };
  const logSet = useMutation({
    mutationFn: (input: SetInput) => api.logTrainingSet(token, id, input),
    onSuccess: refresh,
  });
  const complete = useMutation({
    mutationFn: () => api.completeTrainingSession(token, id),
    onSuccess: async () => {
      setRestFor(null);
      await refresh();
      await queryClient.invalidateQueries({ queryKey: ['trainer-today', token] });
    },
  });
  const publish = useMutation({ mutationFn: () => api.publishTrainingPost(token, id) });
  const suggestions = useQuery({
    queryKey: ['training-suggestions', token, id],
    queryFn: () => api.trainingSuggestions(token, id),
    enabled: data?.status === 'completed',
  });
  const today = useQuery({
    queryKey: ['trainer-today', token],
    queryFn: () => api.trainerToday(token),
    enabled: data?.status === 'completed',
  });
  const step = preferences.data?.loadStepKg ?? 2.5;
  const bar = preferences.data?.barKg ?? 10;
  const day = routine.data?.days.find((one) => one.id === data?.routineDayId);
  const remaining = restFor ? restFor.seconds - restElapsed : 0;

  const logPlanned = (input: SetInput, rest: number | null) => {
    const taken = restFor ? restElapsed : null;
    logSet.mutate({ ...input, ...(taken !== null ? { restSeconds: taken } : {}) }, {
      onSuccess: () => setRestFor(rest ? { startedAt: Date.now(), seconds: rest } : null),
    });
  };
  const workSets = data?.sets.filter((set) => set.kind !== 'warm-up') ?? [];
  const tonnage = workSets.reduce((sum, set) => sum + set.loadKg * set.reps, 0);
  const recordsToday = (today.data?.records ?? [])
    .filter((record) => record.localDay === data?.localDay);

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-24">
      <PageHeader
        title={day ? `${data?.routineTitle ?? say('Plano')} · ${day.label}` : (data?.routineTitle ?? say('Treino livre'))}
        description={data ? `${say('Dia ')}${data.localDay} · ${data.status === 'draft' ? say('em andamento') : say('concluído')}` : say('Carregando…')}
        actions={data?.status === 'draft' ? (
          <Button data-testid="complete-session" disabled={!data.sets.length || complete.isPending} onClick={() => complete.mutate()}>
            <Check /> {say('Concluir treino')}
          </Button>
        ) : (
          <Button variant="outline" data-testid="publish-session" disabled={publish.isPending || publish.isSuccess} onClick={() => publish.mutate()}>
            <Share2 /> {publish.isSuccess ? say('Publicado') : say('Publicar no mural')}
          </Button>
        )}
      />

      {data?.status === 'completed' ? (
        <Card className="space-y-3 p-4" data-testid="session-summary">
          <h2 className="text-lg font-semibold">{say('Resumo do treino')}</h2>
          <dl className="grid grid-cols-3 gap-3 text-center">
            <div><dt className="text-xs text-muted">{say('Séries')}</dt><dd className="text-2xl font-semibold tabular-nums">{workSets.length}</dd></div>
            <div><dt className="text-xs text-muted">{say('Tonelagem')}</dt><dd className="text-2xl font-semibold tabular-nums" data-testid="summary-tonnage">{kg(tonnage)}</dd></div>
            <div><dt className="text-xs text-muted">{say('Recordes')}</dt><dd className="text-2xl font-semibold tabular-nums">{recordsToday.length}</dd></div>
          </dl>
          {recordsToday.length ? (
            <ul className="space-y-1" data-testid="summary-records">
              {recordsToday.map((record) => (
                <li key={record.exerciseName} className="flex items-center gap-2 text-sm"><Trophy className="size-4 text-warning" aria-hidden /> {say('Recorde em')} {record.exerciseName}: {recordText(record)}</li>
              ))}
            </ul>
          ) : null}
          <h3 className="font-semibold">{say('Próxima carga sugerida')}</h3>
          <p className="text-sm text-muted">{say('Sugestão de prescrição. Ainda não foi aceita.')}</p>
          {suggestions.data?.length ? (
            <ul className="space-y-2">
              {suggestions.data.map((suggestion) => (
                <li key={suggestion.exerciseName} data-testid={`suggestion-${suggestion.exerciseName}`} className="rounded-lg border border-border p-2.5 text-sm">
                  {suggestion.exerciseName}{say(': sugestão de')} {kg(suggestion.suggestedLoadKg)}
                  <span className="text-subtle"> (estimativa)</span>
                  {suggestion.lineId
                    ? say('. Gravada como alvo do plano.')
                    : say('. O histórico sustenta a carga, mas o exercício não está no plano, então nada foi gravado.')}
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-subtle">{say('Sem sugestões desta vez.')}</p>}
        </Card>
      ) : null}

      {data?.status === 'draft' && day ? (
        <section aria-label={say('Exercícios do dia')} className="space-y-3">
          {day.lines.map((line) => (
            <PlannedExercise
              key={line.id}
              line={line}
              entry={byName(line.exerciseName)}
              logged={data.sets.filter(
                (set) => nameKey(set.exerciseName) === nameKey(line.exerciseName),
              )}
              step={step}
              bar={bar}
              busy={logSet.isPending}
              onLog={logPlanned}
            />
          ))}
        </section>
      ) : null}
      {routine.isPending && data?.routineDayId ? <Skeleton className="h-48 rounded-xl" /> : null}

      {data?.status === 'draft' ? (
        <ExtraSet
          step={step}
          bar={bar}
          busy={logSet.isPending}
          failed={logSet.isError}
          onLog={(input, done) => logSet.mutate(input, { onSuccess: done })}
        />
      ) : null}

      <Card className="p-4">
        <h2 className="font-semibold">{say('Séries registradas')}</h2>
        {session.isPending ? <Skeleton className="mt-2 h-10 w-full" /> : null}
        {session.isError ? (
          <LoadFailed testId="session-error" what={say('o treino')} onRetry={() => { void session.refetch(); }} />
        ) : null}
        {data && data.sets.length === 0 ? <p className="mt-2 text-sm text-subtle">{say('Nenhuma série ainda.')}</p> : null}
        <ul className="mt-2 space-y-2">
          {data?.sets.map((set) => (
            <li key={set.id} data-testid={`set-${set.position}`} className="flex flex-wrap items-center gap-2 rounded-lg border border-border p-2.5 text-sm">
              <span className="font-medium">{set.exerciseName}</span>
              <span className="font-mono tabular-nums">{kg(set.loadKg)} × {set.reps}</span>
              <Badge variant="default">{kindLabels[set.kind]}</Badge>
              {set.rpe !== null ? <Badge variant="info">{say('RPE')} {set.rpe}</Badge> : null}
              {set.restSeconds !== null ? <Badge variant="secondary" data-testid={`set-${set.position}-rest`}>{say('descanso')} {set.restSeconds}s</Badge> : null}
              {set.supersetGroup !== null ? <Badge variant="outline">{say('bi-set')} {set.supersetGroup}</Badge> : null}
            </li>
          ))}
        </ul>
      </Card>

      {restFor && data?.status === 'draft' ? (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card/95 p-3 backdrop-blur" role="timer" aria-live="off" data-testid="rest-bar">
          <div className="mx-auto flex max-w-4xl items-center gap-3">
            <Timer className="size-5 text-primary" aria-hidden />
            <span className="font-mono text-2xl tabular-nums" data-testid="rest-remaining">{remaining >= 0 ? clock(remaining) : `+${clock(-remaining)}`}</span>
            <span className="text-sm text-muted">{remaining > 0 ? say('de descanso') : say('Pronto para a próxima série')}</span>
            <Button variant="ghost" size="sm" className="ml-auto" data-testid="rest-skip" onClick={() => setRestFor(null)}>{say('Pular')}</Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
