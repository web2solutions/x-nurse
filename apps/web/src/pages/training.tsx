import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router';
import { Play } from 'lucide-react';
import {
  Badge, Button, Card, CardContent, CardHeader, CardTitle, PageHeader,
} from '@x-nurse/ui';
import { api } from '../api';
import { ListEmpty } from '../empty';
import { Skeleton } from '../skeletons';
import { useToken } from './training-hooks';

/** Training home (007): program catalog, member routines, and session entry points. */
export function TrainingPage() {
  const token = useToken();
  const go = useNavigate();
  const queryClient = useQueryClient();
  const programs = useQuery({
    queryKey: ['training-programs', token],
    queryFn: () => api.trainingPrograms(token),
  });
  const routines = useQuery({
    queryKey: ['training-routines', token],
    queryFn: () => api.trainingRoutines(token),
  });
  const start = useMutation({
    mutationFn: (programId: string) => api.startProgram(token, programId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['training-routines', token] });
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
                <ul className="space-y-1 text-sm text-subtle">
                  {program.days.map((day) => (
                    <li key={day.label}>
                      {day.label} · {day.lines.length} exercícios
                    </li>
                  ))}
                </ul>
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
                  <CardContent className="flex flex-wrap gap-2">
                    {routine.days.map((day) => (
                      <Badge key={day.id} variant="default">{day.label}</Badge>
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
        description="Programas do catálogo, suas rotinas e o registro de cada sessão."
        actions={(
          <Button data-testid="start-blank-session" onClick={() => open.mutate()} disabled={open.isPending}>
            <Play /> Iniciar sessão
          </Button>
        )}
      />

      <section aria-label="Programas" className="space-y-3">
        <h2 className="text-lg font-semibold">Programas</h2>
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

      <nav aria-label="Mais de treinos" className="flex flex-wrap gap-2 text-sm">
        <Button variant="ghost" onClick={() => go('/treinos/historico')}>Histórico e recordes</Button>
        <Button variant="ghost" onClick={() => go('/treinos/social')}>Colegas de treino</Button>
        <Button variant="ghost" onClick={() => go('/treinos/ajustes')}>Ajustes de treino</Button>
      </nav>
    </div>
  );
}
