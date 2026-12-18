import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router';
import {
  ArrowDown, ArrowUp, Play, Repeat2, Sparkles,
} from 'lucide-react';
import type { ActivePlan, PlanLineChange } from '@x-nurse/contracts';
import {
  Badge, Button, Card, Dialog, PageHeader,
} from '@x-nurse/ui';
import { api } from '../../api';
import { ListEmpty } from '../../empty';
import { Skeleton } from '../../skeletons';
import { kg, useToken } from '../training-hooks';
import {
  Figure, Stepper, TrainerNav, clock, equipmentText, goalText, levelText, useCatalog, LoadFailed,
} from './kit';

type Line = ActivePlan['days'][number]['lines'][number];

/** One exercise of the plan, changed by steppers, a swap, or a move (016/FR-009). */
function PlanLine({
  line, first, last, onChange, onSwap, busy,
}: {
  line: Line;
  first: boolean;
  last: boolean;
  onChange: (change: PlanLineChange) => void;
  onSwap: () => void;
  busy: boolean;
}) {
  const token = useToken();
  const { byName } = useCatalog(token);
  const entry = byName(line.exerciseName);
  const numbers = (patch: Partial<Record<'setCount' | 'repLow' | 'repHigh' | 'restSeconds', number>>) => {
    const next = {
      setCount: line.setCount,
      repLow: line.repLow,
      repHigh: line.repHigh,
      restSeconds: line.restSeconds ?? 60,
      ...patch,
    };
    onChange({ kind: 'numbers', ...next, repHigh: Math.max(next.repLow, next.repHigh) });
  };
  return (
    <li className="grid gap-3 py-4 sm:grid-cols-[6rem_1fr]" data-testid={`plan-line-${line.id}`}>
      <Link to={entry ? `/treinos/exercicios/${entry.slug}` : '/treinos/exercicios'} aria-label={`Ver a ficha de ${line.exerciseName}`}>
        <Figure entry={entry} className="h-24 w-24" />
      </Link>
      <div className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <h4 className="font-semibold">{line.exerciseName}</h4>
          {line.targetLoadKg !== null ? <Badge variant="info">alvo {kg(line.targetLoadKg)}</Badge> : null}
          <span className="ml-auto flex gap-1">
            <Button variant="ghost" size="icon" aria-label="Subir na ordem" data-testid={`move-up-${line.id}`} disabled={first || busy} onClick={() => onChange({ kind: 'move', direction: 'up' })}><ArrowUp /></Button>
            <Button variant="ghost" size="icon" aria-label="Descer na ordem" data-testid={`move-down-${line.id}`} disabled={last || busy} onClick={() => onChange({ kind: 'move', direction: 'down' })}><ArrowDown /></Button>
            <Button variant="outline" size="sm" data-testid={`swap-line-${line.id}`} disabled={!entry || busy} onClick={onSwap}><Repeat2 /> Trocar</Button>
          </span>
        </div>
        <div className="flex flex-wrap gap-4">
          <Stepper label="Séries" value={line.setCount} min={1} max={10} onChange={(value) => numbers({ setCount: value })} testId={`sets-${line.id}`} />
          <Stepper label="Repetições mínimas" value={line.repLow} min={1} max={50} onChange={(value) => numbers({ repLow: value })} testId={`rep-low-${line.id}`} />
          <Stepper label="Repetições máximas" value={line.repHigh} min={line.repLow} max={50} onChange={(value) => numbers({ repHigh: value })} testId={`rep-high-${line.id}`} />
          <Stepper label="Descanso" value={line.restSeconds ?? 60} step={15} min={0} max={600} format={clock} onChange={(value) => numbers({ restSeconds: value })} testId={`rest-${line.id}`} />
        </div>
      </div>
    </li>
  );
}

/** The week of the active plan, day by day (016/FR-008, FR-009). */
export function TrainingPlanPage() {
  const token = useToken();
  const go = useNavigate();
  const queryClient = useQueryClient();
  const { byName, bySlug } = useCatalog(token);
  const [swapping, setSwapping] = useState<{ lineId: string; slug: string } | null>(null);
  const plan = useQuery({ queryKey: ['trainer-plan', token], queryFn: () => api.activePlan(token) });
  const alternatives = useQuery({
    queryKey: ['trainer-alternatives', token, swapping?.slug, plan.data?.answers.equipment],
    queryFn: () => api.planAlternatives(token, swapping!.slug, plan.data!.answers.equipment),
    enabled: swapping !== null && Boolean(plan.data),
  });
  const change = useMutation({
    mutationFn: ({ lineId, body }: { lineId: string; body: PlanLineChange }) => (
      api.changePlanLine(token, lineId, body)
    ),
    onSuccess: (next) => {
      queryClient.setQueryData(['trainer-plan', token], next);
      void queryClient.invalidateQueries({ queryKey: ['trainer-today', token] });
    },
  });
  const open = useMutation({
    mutationFn: (routineDayId: string) => api.openTrainingSession(token, { routineDayId }),
    onSuccess: (session) => go(`/treinos/sessao/${session.id}`),
  });

  const content = () => {
    if (plan.isPending) {
      return (
        <div role="status" aria-label="Carregando o plano…" className="space-y-3">
          <span className="sr-only">Carregando o plano…</span>
          {[0, 1].map((key) => <Skeleton key={key} className="h-48 rounded-xl" />)}
        </div>
      );
    }
    if (!plan.data) {
      return (
        <ListEmpty
          testId="empty-plan"
          variant="treino"
          title="Monte o seu plano em um minuto"
          description="Escolha a meta, os dias, o tempo, o equipamento e o nível. O app monta a semana para você."
          action={<Button onClick={() => go('/treinos/novo-plano')} data-testid="start-wizard"><Sparkles /> Montar meu plano</Button>}
        />
      );
    }
    const { answers } = plan.data;
    return (
      <div className="space-y-4">
        <Card className="flex flex-wrap items-center gap-2 p-4" data-testid="plan-summary">
          <Badge>{goalText[answers.goal].name}</Badge>
          <Badge variant="outline">{answers.daysPerWeek} dias</Badge>
          <Badge variant="outline">{answers.sessionMinutes} min</Badge>
          <Badge variant="outline">{equipmentText[answers.equipment].name}</Badge>
          <Badge variant="outline">{levelText[answers.level].name}</Badge>
          <Button variant="outline" size="sm" className="ml-auto" data-testid="redo-plan" onClick={() => go('/treinos/novo-plano')}>
            Refazer plano
          </Button>
        </Card>
        {change.isError ? <p role="alert" className="text-sm text-danger">A mudança não foi salva. Tente de novo.</p> : null}
        {plan.data.days.map((day) => (
          <Card key={day.id} className="p-4" data-testid={`plan-day-${day.id}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-lg font-semibold">{day.label}</h3>
              <Button size="sm" data-testid={`start-day-${day.id}`} disabled={open.isPending} onClick={() => open.mutate(day.id)}>
                <Play /> Treinar este dia
              </Button>
            </div>
            <ul className="divide-y divide-border">
              {day.lines.map((line, at) => (
                <PlanLine
                  key={line.id}
                  line={line}
                  first={at === 0}
                  last={at === day.lines.length - 1}
                  busy={change.isPending}
                  onChange={(body) => change.mutate({ lineId: line.id, body })}
                  onSwap={() => {
                    const entry = byName(line.exerciseName);
                    if (entry) setSwapping({ lineId: line.id, slug: entry.slug });
                  }}
                />
              ))}
            </ul>
          </Card>
        ))}
      </div>
    );
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <TrainerNav />
      <PageHeader title={plan.data?.title ?? 'Plano'} description="Ajuste com os botões. Cada mudança é salva na hora." />
      {content()}
      <Dialog
        open={swapping !== null}
        onClose={() => setSwapping(null)}
        title="Trocar exercício"
        description="Mesmo movimento e mesmo músculo, com o seu equipamento."
        side
      >
        {alternatives.isPending ? <Skeleton className="h-40 w-full" /> : null}
        {alternatives.isError ? (
          <LoadFailed testId="alternatives-error" what="as opções" onRetry={() => { void alternatives.refetch(); }} />
        ) : null}
        <ul className="divide-y divide-border">
          {alternatives.data?.map((slug) => {
            const entry = bySlug(slug);
            return (
              <li key={slug}>
                <button
                  type="button"
                  data-testid={`alternative-${slug}`}
                  className="flex w-full items-center gap-3 py-2 text-left hover:bg-elevated"
                  onClick={() => {
                    if (!swapping) return;
                    change.mutate({ lineId: swapping.lineId, body: { kind: 'swap', slug } });
                    setSwapping(null);
                  }}
                >
                  <Figure entry={entry} className="h-14 w-14 shrink-0" still />
                  <span className="font-medium">{entry?.name ?? slug}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </Dialog>
    </div>
  );
}
