import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams } from 'react-router';
import {
  Check, Share2, Timer, X,
} from 'lucide-react';
import type { SetInput } from '@x-nurse/contracts';
import { trainingSetKinds } from '@x-nurse/contracts';
import {
  Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Label, PageHeader, Select,
} from '@x-nurse/ui';
import { api } from '../api';
import { Skeleton } from '../skeletons';
import { kg, useToken } from './training-hooks';

const kindLabels: Record<(typeof trainingSetKinds)[number], string> = {
  work: 'Trabalho',
  'warm-up': 'Aquecimento',
  drop: 'Drop',
  failure: 'Falha',
};

/** Rest timer (007/AC-006.3): stopping it fills the rest field with the elapsed seconds. */
function RestTimer({ onStop }: { onStop: (seconds: number) => void }) {
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (startedAt === null) {
      return undefined;
    }
    const tick = window.setInterval(() => {
      setElapsed(Math.round((Date.now() - startedAt) / 1000));
    }, 500);
    return () => window.clearInterval(tick);
  }, [startedAt]);

  if (startedAt === null) {
    return (
      <Button variant="outline" size="sm" data-testid="rest-start" onClick={() => {
        setStartedAt(Date.now());
        setElapsed(0);
      }}
      >
        <Timer /> Iniciar descanso
      </Button>
    );
  }
  return (
    <span className="flex items-center gap-2">
      <span className="font-mono text-sm tabular-nums" data-testid="rest-elapsed">{elapsed}s</span>
      <Button variant="outline" size="sm" data-testid="rest-stop" onClick={() => {
        const seconds = Math.round((Date.now() - startedAt) / 1000);
        setStartedAt(null);
        onStop(seconds);
      }}
      >
        Parar
      </Button>
    </span>
  );
}

/** Session screen (007): log sets with the previous-set hint and plate math, then complete. */
export function TrainingSessionPage() {
  const token = useToken();
  const { id = '' } = useParams();
  const queryClient = useQueryClient();
  const session = useQuery({
    queryKey: ['training-session', token, id],
    queryFn: () => api.trainingSession(token, id),
  });
  const [exerciseName, setExerciseName] = useState('');
  const [loadKg, setLoadKg] = useState('');
  const [reps, setReps] = useState('');
  const [kind, setKind] = useState<SetInput['kind']>('work');
  const [rpe, setRpe] = useState('');
  const [rest, setRest] = useState('');
  const [superset, setSuperset] = useState('');

  const previous = useQuery({
    queryKey: ['training-previous', token, exerciseName.trim()],
    queryFn: () => api.previousSet(token, exerciseName.trim()),
    enabled: exerciseName.trim().length > 0,
  });
  const loadNumber = Number(loadKg);
  const plates = useQuery({
    queryKey: ['training-plates', token, loadNumber],
    queryFn: () => api.trainingPlates(token, loadNumber),
    enabled: Number.isFinite(loadNumber) && loadNumber > 0,
  });

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['training-session', token, id] });
  };
  const logSet = useMutation({
    mutationFn: (input: SetInput) => api.logTrainingSet(token, id, input),
    onSuccess: refresh,
  });
  const complete = useMutation({
    mutationFn: () => api.completeTrainingSession(token, id),
    onSuccess: refresh,
  });
  const publish = useMutation({
    mutationFn: () => api.publishTrainingPost(token, id),
  });
  const suggestions = useQuery({
    queryKey: ['training-suggestions', token, id],
    queryFn: () => api.trainingSuggestions(token, id),
    enabled: session.data?.status === 'completed',
  });
  const accept = useMutation({
    mutationFn: (exercise: string) => api.acceptSuggestion(token, id, exercise),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['training-suggestions', token, id] });
    },
  });
  const dismiss = useMutation({
    mutationFn: (exercise: string) => api.dismissSuggestion(token, id, exercise),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['training-suggestions', token, id] });
    },
  });

  const { data } = session;
  const submitSet = () => {
    const input: SetInput = {
      exerciseName: exerciseName.trim(),
      loadKg: loadNumber,
      reps: Number(reps),
      kind,
      ...(rpe !== '' ? { rpe: Number(rpe) } : {}),
      ...(rest !== '' ? { restSeconds: Number(rest) } : {}),
      ...(superset.trim() !== '' ? { supersetGroup: superset.trim() } : {}),
      ...(plates.data ? { plates: plates.data } : {}),
    };
    logSet.mutate(input, {
      onSuccess: () => {
        setReps('');
      },
    });
  };

  const setsList = () => {
    if (session.isPending) {
      return (
        <div role="status" aria-label="Carregando séries…" className="space-y-2">
          <span className="sr-only">Carregando séries…</span>
          {[0, 1].map((i) => <Skeleton key={i} className="h-10 w-full" />)}
        </div>
      );
    }
    if (data?.sets.length) {
      return (
        <ul className="space-y-2">
          {data.sets.map((set) => (
            <li
              key={set.id}
              data-testid={`set-${set.position}`}
              className="flex flex-wrap items-center gap-2 rounded-lg border border-border p-2.5 text-sm"
            >
              <span className="font-medium">{set.exerciseName}</span>
              <span className="font-mono tabular-nums">{kg(set.loadKg)} × {set.reps}</span>
              <Badge variant="default">{kindLabels[set.kind]}</Badge>
              {set.rpe !== null ? <Badge variant="info">RPE {set.rpe}</Badge> : null}
              {set.restSeconds !== null ? (
                <Badge variant="secondary" data-testid={`set-${set.position}-rest`}>
                  descanso {set.restSeconds}s
                </Badge>
              ) : null}
              {set.supersetGroup !== null ? <Badge variant="outline">bi-set {set.supersetGroup}</Badge> : null}
            </li>
          ))}
        </ul>
      );
    }
    return <p className="text-sm text-subtle">Nenhuma série ainda.</p>;
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader
        title={data?.routineTitle ?? 'Sessão livre'}
        description={data ? `Dia ${data.localDay} · ${data.status === 'draft' ? 'em andamento' : 'concluída'}` : 'Carregando…'}
        actions={data?.status === 'draft' ? (
          <Button
            data-testid="complete-session"
            disabled={!data.sets.length || complete.isPending}
            onClick={() => complete.mutate()}
          >
            <Check /> Concluir sessão
          </Button>
        ) : (
          <Button
            variant="outline"
            data-testid="publish-session"
            disabled={publish.isPending || publish.isSuccess}
            onClick={() => publish.mutate()}
          >
            <Share2 /> {publish.isSuccess ? 'Publicado' : 'Publicar no mural'}
          </Button>
        )}
      />

      {data?.status === 'draft' ? (
        <Card>
          <CardHeader><CardTitle>Registrar série</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div className="grid gap-2 md:grid-cols-[2fr_repeat(3,1fr)]">
              <div>
                <Label htmlFor="set-exercise">Exercício</Label>
                <Input
                  id="set-exercise"
                  data-testid="set-exercise"
                  value={exerciseName}
                  onChange={(event) => setExerciseName(event.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="set-load">Carga (kg)</Label>
                <Input
                  id="set-load"
                  data-testid="set-load"
                  type="number"
                  min={0}
                  value={loadKg}
                  onChange={(event) => setLoadKg(event.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="set-reps">Repetições</Label>
                <Input
                  id="set-reps"
                  data-testid="set-reps"
                  type="number"
                  min={1}
                  value={reps}
                  onChange={(event) => setReps(event.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="set-kind">Tipo</Label>
                <Select
                  id="set-kind"
                  data-testid="set-kind"
                  value={kind}
                  onChange={(event) => setKind(event.target.value as SetInput['kind'])}
                >
                  {trainingSetKinds.map((option) => (
                    <option key={option} value={option}>{kindLabels[option]}</option>
                  ))}
                </Select>
              </div>
            </div>
            <div className="grid gap-2 md:grid-cols-[1fr_1fr_auto]">
              <div>
                <Label htmlFor="set-rest">Descanso (s)</Label>
                <Input
                  id="set-rest"
                  data-testid="set-rest"
                  type="number"
                  min={0}
                  value={rest}
                  onChange={(event) => setRest(event.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="set-superset">Bi-set (opcional)</Label>
                <Input
                  id="set-superset"
                  data-testid="set-superset"
                  value={superset}
                  placeholder="Ex.: A1"
                  onChange={(event) => setSuperset(event.target.value)}
                />
              </div>
              <div className="flex items-end">
                <RestTimer onStop={(seconds) => setRest(String(seconds))} />
              </div>
            </div>
            <div className="grid gap-2 md:grid-cols-[1fr_3fr]">
              <div>
                <Label htmlFor="set-rpe">RPE (opcional)</Label>
                <Input
                  id="set-rpe"
                  data-testid="set-rpe"
                  type="number"
                  min={1}
                  max={10}
                  value={rpe}
                  onChange={(event) => setRpe(event.target.value)}
                />
              </div>
              <div className="space-y-1 text-sm text-subtle">
                {previous.data ? (
                  <p data-testid="previous-set">
                    Última vez (histórico): {kg(previous.data.loadKg)} × {previous.data.reps}
                    {' '}({kindLabels[previous.data.kind as keyof typeof kindLabels]})
                  </p>
                ) : null}
                {plates.data ? (
                  <p data-testid="plates">
                    Barra {kg(plates.data.barKg)} + anilhas: {plates.data.platesKg.map((plate) => kg(plate)).join(' + ')}
                    {plates.data.remainderKg > 0 ? ` · restam ${kg(plates.data.remainderKg)}` : ''}
                  </p>
                ) : null}
                {loadNumber > 0 && plates.data === null ? (
                  <p role="alert">Carga indisponível com a sua barra e anilhas.</p>
                ) : null}
              </div>
            </div>
            <Button
              data-testid="log-set"
              disabled={
                !exerciseName.trim() || !(loadNumber >= 0) || !Number(reps) || logSet.isPending
              }
              onClick={submitSet}
            >
              Registrar série
            </Button>
            {logSet.isError ? <p role="alert" className="text-sm text-danger">Série recusada. Revise os valores.</p> : null}
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader><CardTitle>Séries registradas</CardTitle></CardHeader>
        <CardContent>
          {setsList()}
        </CardContent>
      </Card>

      {data?.status === 'completed' ? (
        <Card>
          <CardHeader><CardTitle>Sugestões de progressão</CardTitle></CardHeader>
          <CardContent>
            {suggestions.data?.length ? (
              <ul className="space-y-2">
                {suggestions.data.map((suggestion) => (
                  <li
                    key={suggestion.exerciseName}
                    data-testid={`suggestion-${suggestion.exerciseName}`}
                    className="flex flex-wrap items-center gap-2 rounded-lg border border-border p-2.5 text-sm"
                  >
                    <span className="flex-1">
                      {suggestion.exerciseName}: sugestão de {kg(suggestion.suggestedLoadKg)}
                      <span className="text-subtle"> (estimativa)</span>
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      data-testid={`accept-${suggestion.exerciseName}`}
                      disabled={!suggestion.lineId || accept.isPending}
                      onClick={() => accept.mutate(suggestion.exerciseName)}
                    >
                      <Check /> Aceitar
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      data-testid={`dismiss-${suggestion.exerciseName}`}
                      disabled={dismiss.isPending}
                      onClick={() => dismiss.mutate(suggestion.exerciseName)}
                    >
                      <X /> Dispensar
                    </Button>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-subtle">Sem sugestões desta vez.</p>}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
