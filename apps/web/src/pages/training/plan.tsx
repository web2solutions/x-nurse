import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router';
import {
  ArrowDown, ArrowUp, ArrowLeftRight, BarChart3, Play, Plus, Repeat2, Sparkles, Trash2,
} from 'lucide-react';
import type {
  ActivePlan, CatalogEntryView, PlanLineChange, RoutineInput,
} from '@x-nurse/contracts';
import {
  Badge, Button, Card, Dialog, PageHeader, Tabs, cn,
} from '@x-nurse/ui';
import { api } from '../../api';
import { ListEmpty } from '../../empty';
import { Skeleton } from '../../skeletons';
import { kg, useToken } from '../training-hooks';
import {
  Figure, Picker, Stepper, TrainerNav, clock, equipmentText, goalText, levelText, originText,
  useCatalog, weekdayText, LoadFailed,
} from './kit';
import { say } from '../../say';

const letters = 'ABCDEFGHIJKLMN';

const routineOf = (plan: ActivePlan): RoutineInput => ({
  title: plan.title,
  days: plan.days.map((day) => ({
    label: day.label,
    lines: day.lines.map((line) => ({
      exerciseName: line.exerciseName,
      setCount: line.setCount,
      repLow: line.repLow,
      repHigh: line.repHigh,
      restSeconds: line.restSeconds,
    })),
  })),
});

const allWeekdays = [1, 2, 3, 4, 5, 6, 7] as const;

/**
 * The plan's training weekdays, chosen by tapping (016/FR-022). At least one stays chosen; each
 * tap is saved at once and the week on Today follows it.
 */
function WeekdayPicker({ planId, weekdays }: { planId: string; weekdays: number[] }) {
  const token = useToken();
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: (next: number[]) => api.setTrainerPlanWeekdays(token, planId, next),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['trainer-plan', token] }),
        queryClient.invalidateQueries({ queryKey: ['trainer-today', token] }),
        queryClient.invalidateQueries({ queryKey: ['trainer-plans', token] }),
      ]);
    },
  });
  const chosen = new Set(weekdays);
  const toggle = (day: number) => {
    const next = chosen.has(day)
      ? weekdays.filter((value) => value !== day)
      : [...weekdays, day].sort((left, right) => left - right);
    if (next.length > 0) save.mutate(next);
  };
  return (
    <div className="space-y-2" data-testid="plan-weekdays">
      <p className="text-sm font-medium" id="weekdays-label">{say('Dias de treino na semana')}</p>
      <div role="group" aria-labelledby="weekdays-label" className="flex flex-wrap gap-1.5">
        {allWeekdays.map((day) => (
          <button
            key={day}
            type="button"
            aria-pressed={chosen.has(day)}
            data-testid={`weekday-${day}`}
            disabled={save.isPending || (chosen.has(day) && chosen.size === 1)}
            onClick={() => toggle(day)}
            className={cn(
              'min-h-10 min-w-12 rounded-full border px-3 text-sm font-medium transition-colors disabled:opacity-60',
              chosen.has(day) ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-muted hover:bg-elevated',
            )}
          >
            {weekdayText[day]}
          </button>
        ))}
      </div>
      {save.isError ? <p role="alert" className="text-sm text-danger">{say('Os dias não foram salvos. Tente de novo.')}</p> : null}
    </div>
  );
}

type Line = ActivePlan['days'][number]['lines'][number];

/** One exercise of the plan, changed by steppers, a swap, or a move (016/FR-009). */
function PlanLine({
  line, first, last, onChange, onSwap, onRemove, busy,
}: {
  line: Line;
  first: boolean;
  last: boolean;
  onChange: (change: PlanLineChange) => void;
  onSwap: () => void;
  onRemove: () => void;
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
      <Link to={entry ? `/treinos/exercicios/${entry.slug}` : '/treinos/exercicios'} aria-label={`${say('Ver a ficha de ')}${line.exerciseName}`}>
        <Figure entry={entry} className="h-24 w-24" />
      </Link>
      <div className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <h4 className="font-semibold">{line.exerciseName}</h4>
          {line.targetLoadKg !== null ? <Badge variant="info">{'alvo'} {kg(line.targetLoadKg)}</Badge> : null}
          <span className="ml-auto flex gap-1">
            <Button variant="ghost" size="icon" aria-label={say('Subir na ordem')} data-testid={`move-up-${line.id}`} disabled={first || busy} onClick={() => onChange({ kind: 'move', direction: 'up' })}><ArrowUp /></Button>
            <Button variant="ghost" size="icon" aria-label={say('Descer na ordem')} data-testid={`move-down-${line.id}`} disabled={last || busy} onClick={() => onChange({ kind: 'move', direction: 'down' })}><ArrowDown /></Button>
            <Button variant="outline" size="sm" data-testid={`swap-line-${line.id}`} disabled={!entry || busy} onClick={onSwap}><Repeat2 /> {say('Trocar')}</Button>
            <Button variant="ghost" size="icon" aria-label={`${say('Remover ')}${line.exerciseName}`} data-testid={`remove-line-${line.id}`} disabled={busy} onClick={onRemove}><Trash2 /></Button>
          </span>
        </div>
        <div className="flex flex-wrap gap-4">
          <Stepper label={say('Séries')} value={line.setCount} min={1} max={10} onChange={(value) => numbers({ setCount: value })} testId={`sets-${line.id}`} />
          <Stepper label={say('Repetições mínimas')} value={line.repLow} min={1} max={50} onChange={(value) => numbers({ repLow: value })} testId={`rep-low-${line.id}`} />
          <Stepper label={say('Repetições máximas')} value={line.repHigh} min={line.repLow} max={50} onChange={(value) => numbers({ repHigh: value })} testId={`rep-high-${line.id}`} />
          <Stepper label={say('Descanso')} value={line.restSeconds ?? 60} step={15} min={0} max={600} format={clock} onChange={(value) => numbers({ restSeconds: value })} testId={`rest-${line.id}`} />
        </div>
      </div>
    </li>
  );
}

/**
 * The active plan of any origin (016/FR-008, FR-009, FR-020, FR-022): one tab per day, the
 * training weekdays, and the way to its statistics, to another plan, or to a new one.
 */
export function TrainingPlanPage() {
  const token = useToken();
  const go = useNavigate();
  const queryClient = useQueryClient();
  const { byName, bySlug } = useCatalog(token);
  const [swapping, setSwapping] = useState<{ lineId: string; slug: string } | null>(null);
  const [dayId, setDayId] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const plan = useQuery({ queryKey: ['trainer-plan', token], queryFn: () => api.activePlan(token) });
  const equipment = plan.data?.answers?.equipment ?? 'gym';
  const alternatives = useQuery({
    queryKey: ['trainer-alternatives', token, swapping?.slug, equipment],
    queryFn: () => api.planAlternatives(token, swapping!.slug, equipment),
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
  const rewrite = useMutation({
    mutationFn: ({ id, body }: { id: string; body: RoutineInput }) => (
      api.updateRoutine(token, id, body)
    ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['trainer-plan', token] });
      await queryClient.invalidateQueries({ queryKey: ['trainer-today', token] });
    },
  });
  const saveDays = (next: ActivePlan) => {
    if (next.days.length === 0 || next.days.some((day) => day.lines.length === 0)) {
      return;
    }
    rewrite.mutate({ id: next.id, body: routineOf(next) });
  };
  const addExercise = (entry: CatalogEntryView) => {
    const current = plan.data;
    const day = current?.days.find((row) => row.id === dayId) ?? current?.days[0];
    if (!current || !day) {
      return;
    }
    saveDays({
      ...current,
      days: current.days.map((row) => (row.id !== day.id ? row : {
        ...row,
        lines: [...row.lines, {
          id: entry.slug,
          exerciseName: entry.name,
          setCount: 3,
          repLow: 8,
          repHigh: 12,
          restSeconds: 90,
          targetLoadKg: null,
        }],
      })),
    });
  };

  const content = () => {
    if (plan.isPending) {
      return (
        <div role="status" aria-label={say('Carregando o plano…')} className="space-y-3">
          <span className="sr-only">{say('Carregando o plano…')}</span>
          {[0, 1].map((key) => <Skeleton key={key} className="h-48 rounded-xl" />)}
        </div>
      );
    }
    if (plan.isError) {
      return <LoadFailed testId="plan-error" what={say('o plano')} onRetry={() => { void plan.refetch(); }} />;
    }
    if (!plan.data) {
      return (
        <ListEmpty
          testId="empty-plan"
          variant="treino"
          title={say('Monte o seu plano em um minuto')}
          description={say('Escolha a meta, os dias, o tempo, o equipamento e o nível. O app monta a semana para você.')}
          action={(
            <div className="flex flex-wrap justify-center gap-2">
              <Button onClick={() => go('/treinos/novo-plano')} data-testid="start-wizard"><Sparkles /> {say('Montar meu plano')}</Button>
              <Button variant="outline" onClick={() => go('/treinos/planos')} data-testid="open-plans">{say('Meus planos')}</Button>
            </div>
          )}
        />
      );
    }
    const { answers, days } = plan.data;
    const day = days.find((row) => row.id === dayId) ?? days[0];
    return (
      <div className="space-y-4">
        <Card className="space-y-4 p-4" data-testid="plan-summary">
          <div className="flex flex-wrap items-center gap-2">
            {answers ? (
              <>
                <Badge>{goalText[answers.goal].name}</Badge>
                <Badge variant="outline">{answers.daysPerWeek} {'dias'}</Badge>
                <Badge variant="outline">{answers.sessionMinutes} {'min'}</Badge>
                <Badge variant="outline">{equipmentText[answers.equipment].name}</Badge>
                <Badge variant="outline">{levelText[answers.level].name}</Badge>
              </>
            ) : (
              <>
                <Badge>{originText[plan.data.origin]}</Badge>
                <Badge variant="outline">{days.length} {days.length === 1 ? 'dia' : 'dias'}</Badge>
              </>
            )}
            <span className="ml-auto flex flex-wrap gap-2">
              <Button variant="outline" size="sm" data-testid="plan-stats" onClick={() => go(`/treinos/planos/${plan.data!.id}`)}>
                <BarChart3 /> {say('Estatísticas')}
              </Button>
              <Button variant="outline" size="sm" data-testid="switch-plan" onClick={() => go('/treinos/planos')}>
                <ArrowLeftRight /> {say('Trocar de plano')}
              </Button>
              <Button variant="outline" size="sm" data-testid="redo-plan" onClick={() => go('/treinos/novo-plano')}>
                <Sparkles /> {say('Novo plano')}
              </Button>
            </span>
          </div>
          <WeekdayPicker planId={plan.data.id} weekdays={plan.data.weekdays} />
        </Card>
        {change.isError || rewrite.isError ? <p role="alert" className="text-sm text-danger">{say('A mudança não foi salva. Tente de novo.')}</p> : null}
        {open.isError ? <p role="alert" className="text-sm text-danger">{say('Não foi possível abrir o treino. Tente de novo.')}</p> : null}
        {days.length === 0 || !day ? (
          <ListEmpty
            testId="plan-no-days"
            variant="treino"
            title={say('Este plano ainda não tem dias')}
            description={say('Abra a rotina para escolher os exercícios de cada dia.')}
            action={<Button onClick={() => go(`/treinos/rotinas/${plan.data!.id}`)}>{say('Editar a rotina')}</Button>}
          />
        ) : (
          <>
            {days.length > 1 ? (
              <Tabs label={say('Dias do plano')} tabs={days.map((row) => ({ id: row.id, label: row.label }))} value={day.id} onChange={setDayId} />
            ) : null}
            <Card className="p-4" role={days.length > 1 ? 'tabpanel' : undefined} data-testid={`plan-day-${day.id}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-lg font-semibold">{day.label}</h3>
                  <p className="text-sm text-muted">{day.lines.length} {say('exercícios ·')} {day.lines.reduce((sum, line) => sum + line.setCount, 0)} {say('séries')}</p>
                </div>
                <Button size="sm" data-testid={`start-day-${day.id}`} disabled={open.isPending} onClick={() => open.mutate(day.id)}>
                  <Play /> {say('Treinar este dia')}
                </Button>
              </div>
              <ul className="divide-y divide-border">
                {day.lines.map((line, at) => (
                  <PlanLine
                    key={line.id}
                    line={line}
                    first={at === 0}
                    last={at === day.lines.length - 1}
                    busy={change.isPending || rewrite.isPending}
                    onChange={(body) => change.mutate({ lineId: line.id, body })}
                    onSwap={() => {
                      const entry = byName(line.exerciseName);
                      if (entry) setSwapping({ lineId: line.id, slug: entry.slug });
                    }}
                    onRemove={() => {
                      if (!plan.data || day.lines.length < 2) {
                        return;
                      }
                      saveDays({
                        ...plan.data,
                        days: plan.data.days.map((row) => (row.id !== day.id ? row : {
                          ...row,
                          lines: row.lines.filter((item) => item.id !== line.id),
                        })),
                      });
                    }}
                  />
                ))}
              </ul>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button variant="outline" size="sm" data-testid="plan-add-line" onClick={() => setPicking(true)}>
                  <Plus /> {say('Adicionar exercício')}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  data-testid="plan-add-day"
                  disabled={days.length >= 14}
                  onClick={() => {
                    if (!plan.data) {
                      return;
                    }
                    const label = `${say('Dia ')}${letters[plan.data.days.length] ?? plan.data.days.length + 1}`;
                    const source = day.lines[0];
                    if (!source) {
                      return;
                    }
                    saveDays({
                      ...plan.data,
                      days: [...plan.data.days, {
                        id: label,
                        label,
                        lines: [{ ...source, id: `${source.id}-copy` }],
                      }],
                    });
                  }}
                >
                  <Plus /> {say('Adicionar dia')}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  data-testid="plan-remove-day"
                  disabled={days.length < 2}
                  onClick={() => {
                    if (!plan.data) {
                      return;
                    }
                    saveDays({
                      ...plan.data,
                      days: plan.data.days.filter((row) => row.id !== day.id),
                    });
                    setDayId(null);
                  }}
                >
                  <Trash2 /> {say('Remover dia')}
                </Button>
              </div>
            </Card>
          </>
        )}
      </div>
    );
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <TrainerNav />
      <PageHeader title={plan.data?.title ?? say('Plano')} description={say('Ajuste com os botões. Cada mudança é salva na hora.')} />
      {content()}
      <Picker open={picking} onClose={() => setPicking(false)} onPick={addExercise} />
      <Dialog
        open={swapping !== null}
        onClose={() => setSwapping(null)}
        title={say('Trocar exercício')}
        description={say('Mesmo movimento e mesmo músculo, com o seu equipamento.')}
        side
      >
        {alternatives.isPending ? <Skeleton className="h-40 w-full" /> : null}
        {alternatives.isError ? (
          <LoadFailed testId="alternatives-error" what={say('as opções')} onRetry={() => { void alternatives.refetch(); }} />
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
