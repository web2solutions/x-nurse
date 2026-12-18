import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router';
import { Play } from 'lucide-react';
import {
  Button, Card, CardContent, CardHeader, CardTitle, PageHeader,
} from '@x-nurse/ui';
import { api } from '../api';
import { ListEmpty } from '../empty';
import { Skeleton } from '../skeletons';
import { PlateCredit } from '../anatomy-plate';
import { ExerciseFigure, exerciseFacts } from '../training-station';
import { kg, useToken } from './training-hooks';

/** Training home (007): program catalog, member routines, and session entry points. */
export function TrainingPage() {
  const token = useToken();
  const go = useNavigate();
  const queryClient = useQueryClient();
  const programs = useQuery({
    queryKey: ['training-programs', token],
    queryFn: () => api.trainingPrograms(token),
  });
  const catalog = useQuery({
    queryKey: ['public-exercises'],
    queryFn: () => api.publicExerciseCatalog(),
  });
  const routines = useQuery({
    queryKey: ['training-routines', token],
    queryFn: () => api.trainingRoutines(token),
  });
  const start = useMutation({
    mutationFn: (programId: string) => api.startProgram(token, programId),
    onSuccess: async (routine) => {
      await queryClient.invalidateQueries({ queryKey: ['training-routines', token] });
      go(`/treinos/rotinas/${routine.id}`);
    },
  });
  const open = useMutation({
    mutationFn: () => api.openTrainingSession(token),
    onSuccess: (session) => go(`/treinos/sessao/${session.id}`),
  });

  const programCards = () => {
    if (programs.isPending) {
      return (
        <div role="status" aria-label="Carregando programas…" className="grid gap-3 md:grid-cols-2">
          <span className="sr-only">Carregando programas…</span>
          {[0, 1].map((i) => <Skeleton key={i} className="h-44 rounded-xl" />)}
        </div>
      );
    }
    if (programs.data?.length) {
      return (
        <div className="grid gap-3 md:grid-cols-2">
          {programs.data.map((program) => (
            <Card key={program.id} data-testid={`program-${program.id}`}>
              <CardHeader>
                <CardTitle>{program.title}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {program.days.map((day) => (
                  <div key={day.label} className="space-y-2">
                    <p className="text-sm font-medium">{day.label}</p>
                    <ul className="space-y-2">
                      {day.lines.map((line) => {
                        const facts = exerciseFacts(catalog.data, line.exerciseName);
                        return (
                          <li key={line.exerciseName} className="flex items-center gap-3">
                            <ExerciseFigure facts={facts} sets={line.setCount} size="row" />
                            <div className="min-w-0">
                              <p className="font-medium">{line.exerciseName}</p>
                              <dl className="flex gap-3 font-mono text-xs tabular-nums">
                                <div><dt className="text-subtle">Séries</dt><dd>{line.setCount}</dd></div>
                                <div><dt className="text-subtle">Repetições</dt><dd>{`${line.repLow}–${line.repHigh}`}</dd></div>
                                {line.restSeconds !== null ? (
                                  <div><dt className="text-subtle">Descanso</dt><dd>{line.restSeconds}</dd></div>
                                ) : null}
                              </dl>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
                <Button
                  variant="outline"
                  data-testid={`start-program-${program.id}`}
                  disabled={start.isPending}
                  onClick={() => start.mutate(program.id)}
                >
                  Começar este programa
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      );
    }
    return (
      <ListEmpty
        testId="empty-programs"
        variant="treino"
        title="Nenhum programa publicado"
        description="Quando a equipe publicar programas, eles aparecem aqui com os dias e exercícios de cada um."
      />
    );
  };

  const routineCards = () => {
    if (routines.isPending) {
      return (
        <div role="status" aria-label="Carregando rotinas…" className="grid gap-3 md:grid-cols-2">
          <span className="sr-only">Carregando rotinas…</span>
          {[0, 1].map((i) => <Skeleton key={i} className="h-32 rounded-xl" />)}
        </div>
      );
    }
    if (routines.data?.length) {
      return (
        <ul className="grid gap-3 md:grid-cols-2">
          {routines.data.map((routine) => (
            <li key={routine.id}>
              <Link to={`/treinos/rotinas/${routine.id}`} data-testid={`routine-${routine.id}`}>
                <Card className="h-full transition-colors hover:border-primary/40">
                  <CardHeader>
                    <CardTitle>{routine.title}</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {routine.days.map((day) => (
                      <div key={day.id} className="space-y-2">
                        <p className="text-sm font-medium">{day.label}</p>
                        <ul className="space-y-2">
                          {day.lines.map((line) => {
                            const facts = exerciseFacts(catalog.data, line.exerciseName);
                            return (
                              <li key={line.id} className="flex items-center gap-3">
                                <ExerciseFigure facts={facts} sets={line.setCount} size="row" />
                                <div className="min-w-0">
                                  <p className="font-medium">{line.exerciseName}</p>
                                  <dl className="flex flex-wrap gap-3 font-mono text-xs tabular-nums">
                                    <div><dt className="text-subtle">Séries</dt><dd>{line.setCount}</dd></div>
                                    <div>
                                      <dt className="text-subtle">Repetições</dt>
                                      <dd>{`${line.repLow}–${line.repHigh}`}</dd>
                                    </div>
                                    {line.restSeconds !== null ? (
                                      <div><dt className="text-subtle">Descanso</dt><dd>{line.restSeconds}</dd></div>
                                    ) : null}
                                    {line.targetLoadKg !== null ? (
                                      <div><dt className="text-subtle">Carga</dt><dd>{kg(line.targetLoadKg)}</dd></div>
                                    ) : null}
                                  </dl>
                                </div>
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      );
    }
    return (
      <ListEmpty
        testId="empty-routines"
        variant="treino"
        title="Nenhuma rotina ainda"
        description="Comece por um programa do catálogo ou monte a sua. As rotinas aparecem aqui com os dias de treino."
      />
    );
  };

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <PageHeader
        title="Treinos"
        actions={(
          <Button data-testid="start-blank-session" onClick={() => open.mutate()} disabled={open.isPending}>
            <Play /> Iniciar sessão
          </Button>
        )}
      />

      <section aria-label="Programas" className="space-y-3">
        <h2 className="text-lg font-semibold">Programas</h2>
        {start.isError ? (
          <p role="alert" className="text-sm text-danger">Não foi possível começar o programa.</p>
        ) : null}
        {programCards()}
      </section>

      <section aria-label="Rotinas" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Suas rotinas</h2>
          <Button variant="outline" data-testid="new-routine" onClick={() => go('/treinos/rotinas/nova')}>
            Nova rotina
          </Button>
        </div>
        {routineCards()}
      </section>

      <PlateCredit />

      <nav aria-label="Mais de treinos" className="flex flex-wrap gap-2 text-sm">
        <Button variant="ghost" onClick={() => go('/treinos/historico')}>Histórico e recordes</Button>
        <Button variant="ghost" onClick={() => go('/treinos/social')}>Colegas de treino</Button>
        <Button variant="ghost" onClick={() => go('/treinos/ajustes')}>Ajustes de treino</Button>
      </nav>
    </div>
  );
}
