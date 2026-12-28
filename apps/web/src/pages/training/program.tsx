import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router';
import { Play } from 'lucide-react';
import {
  Badge, Button, Card, PageHeader,
} from '@x-nurse/ui';
import { api } from '../../api';
import { ListEmpty } from '../../empty';
import { Skeleton } from '../../skeletons';
import { useToken } from '../training-hooks';
import {
  Figure, TrainerNav, clock, muscleText, reps, useCatalog, LoadFailed,
} from './kit';
import { SwitchDialog, usePlanRefresh, usePlans } from './plans';
import { say } from '../../say';

/**
 * A team program in full (007/FR-001, 016/FR-020, FR-023): every day with every exercise drawn,
 * and one button that makes it the active plan. A program the member used before comes back as
 * the same plan, with its history, instead of a second copy.
 */
export function TrainingProgramPage() {
  const token = useToken();
  const go = useNavigate();
  const { id = '' } = useParams();
  const { byName } = useCatalog(token);
  const refresh = usePlanRefresh();
  const plans = usePlans();
  const [confirming, setConfirming] = useState(false);
  const programs = useQuery({ queryKey: ['training-programs', token], queryFn: () => api.trainingPrograms(token) });
  const program = programs.data?.find((row) => row.id === id);
  const active = plans.data?.find((plan) => plan.active) ?? null;
  const earlier = plans.data?.find((plan) => plan.origin === 'team' && plan.title === program?.title) ?? null;
  const use = useMutation({
    mutationFn: async () => {
      if (earlier) {
        await api.activateTrainerPlan(token, earlier.id);
        return;
      }
      await api.startProgram(token, id);
    },
    onSuccess: async () => {
      setConfirming(false);
      await refresh();
      go('/treinos/plano');
    },
  });

  const body = () => {
    if (programs.isPending) return <Skeleton className="h-96 rounded-xl" />;
    if (programs.isError) {
      return <LoadFailed testId="program-error" what={say('o programa')} onRetry={() => { void programs.refetch(); }} />;
    }
    if (!program) {
      return (
        <ListEmpty
          testId="program-missing"
          variant="treino"
          title={say('Programa não encontrado')}
          description={say('Ele pode ter saído do catálogo da equipe.')}
          action={<Link to="/treinos#programas" className="text-primary-text underline">{say('Ver os programas')}</Link>}
        />
      );
    }
    const muscles = [...new Set(program.days.flatMap((day) => day.lines
      .map((line) => byName(line.exerciseName)?.primaryMuscle)
      .filter((muscle) => muscle !== undefined)))];
    const isActive = Boolean(earlier && active && earlier.id === active.id);
    return (
      <div className="space-y-6">
        <Card className="flex flex-wrap items-center gap-3 p-4" data-testid="program-summary">
          <Badge>{program.days.length} {program.days.length === 1 ? 'dia' : 'dias'}</Badge>
          <Badge variant="outline">{program.days.reduce((sum, day) => sum + day.lines.length, 0)} {say('exercícios')}</Badge>
          {muscles.map((muscle) => <Badge key={muscle} variant="secondary">{muscleText[muscle] ?? muscle}</Badge>)}
          <span className="ml-auto">
            {isActive ? (
              <Badge variant="success">{say('Seu plano ativo')}</Badge>
            ) : (
              <Button size="lg" data-testid="use-program" disabled={use.isPending || plans.isPending} onClick={() => (active ? setConfirming(true) : use.mutate())}>
                <Play /> {say('Usar este plano')}
              </Button>
            )}
          </span>
        </Card>
        {use.isError && !confirming ? <p role="alert" className="text-sm text-danger">{say('Não foi possível usar este plano. Tente de novo.')}</p> : null}
        {earlier && !isActive ? (
          <p className="text-sm text-muted" data-testid="program-used-before">
            {say('Você já usou este programa. Ao usar de novo, ele volta com o seu histórico.')}
          </p>
        ) : null}
        <div className="grid gap-4 lg:grid-cols-2">
          {program.days.map((day) => (
            <Card key={day.label} className="space-y-3 p-4" data-testid={`program-day-${day.label}`}>
              <h2 className="text-lg font-semibold">{day.label}</h2>
              <ol className="divide-y divide-border">
                {day.lines.map((line) => {
                  const entry = byName(line.exerciseName);
                  return (
                    <li key={line.exerciseName} className="flex items-center gap-3 py-2">
                      <Figure entry={entry} className="h-14 w-14 shrink-0" still />
                      <div className="min-w-0 flex-1">
                        {entry ? (
                          <Link to={`/treinos/exercicios/${entry.slug}`} className="block truncate font-medium hover:underline">{line.exerciseName}</Link>
                        ) : <p className="truncate font-medium">{line.exerciseName}</p>}
                        <p className="font-mono text-xs tabular-nums text-muted">
                          {line.setCount} × {reps(line.repLow, line.repHigh)}
                          {line.restSeconds !== null ? `${say(' · descanso ')}${clock(line.restSeconds)}` : ''}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </Card>
          ))}
        </div>
      </div>
    );
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <TrainerNav />
      <nav aria-label={say('Caminho')} className="text-sm">
        <Link to="/treinos#programas" className="text-primary-text hover:underline">{say('Programas da equipe')}</Link>
      </nav>
      <PageHeader title={program?.title ?? say('Programa')} description={say('Programa montado pela equipe, com todos os dias e exercícios.')} />
      {body()}
      <SwitchDialog
        open={confirming}
        onClose={() => { setConfirming(false); use.reset(); }}
        onConfirm={() => use.mutate()}
        busy={use.isPending}
        failed={use.isError}
        target={program?.title ?? ''}
        current={active?.title ?? null}
      />
    </div>
  );
}
