import { useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { ArrowLeft, Check, Repeat2 } from 'lucide-react';
import {
  trainerEquipment, trainerGoals, trainerLevels, trainerSessionLengths,
  type PlanAnswersInput, type PlanSaveInput,
} from '@x-nurse/contracts';
import {
  Button, Card, Dialog, PageHeader, cn,
} from '@x-nurse/ui';
import { api } from '../../api';
import { Skeleton } from '../../skeletons';
import { useToken } from '../training-hooks';
import {
  Figure, TrainerNav, clock, equipmentText, goalText, levelText, reps, useCatalog, LoadFailed,
} from './kit';
import { say, spoken } from '../../say';

type Swap = PlanSaveInput['swaps'][number];

/** The drawing each goal card shows: a lift that stands for the goal. */
const goalFigure: Record<PlanAnswersInput['goal'], string> = {
  hypertrophy: 'supino-reto-halteres',
  strength: 'levantamento-terra',
  'fat-loss': 'burpee',
  health: 'agachamento-goblet',
  endurance: 'flexao',
  athletic: 'salto-caixa',
  mobility: 'rotacao-toracica',
};

const equipmentFigure: Record<PlanAnswersInput['equipment'], string> = {
  gym: 'puxada-alta',
  dumbbells: 'rosca-alternada',
  home: 'agachamento-livre',
  bands: 'remada-elastico',
};

const steps = ['goal', 'days', 'minutes', 'equipment', 'level'] as const;
type Step = (typeof steps)[number] | 'preview';

const stepTitle: Record<Step, string> = spoken({
  goal: 'Qual é a sua meta?',
  days: 'Quantos dias por semana?',
  minutes: 'Quanto tempo por treino?',
  equipment: 'Onde você treina?',
  level: 'Qual é a sua experiência?',
  preview: 'A sua semana',
});

/** One big tap target of the wizard. */
function Tile({
  chosen, onPick, testId, children, className,
}: {
  chosen: boolean;
  onPick: () => void;
  testId: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={chosen}
      data-testid={testId}
      onClick={onPick}
      className={cn(
        'flex min-h-20 w-full flex-col items-start gap-1 rounded-xl border p-4 text-left transition-colors',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
        chosen ? 'border-primary bg-primary/10' : 'border-border bg-card hover:border-primary/50',
        className,
      )}
    >
      {children}
    </button>
  );
}

/**
 * The plan wizard (016/FR-006, FR-007): five screens of taps, then the generated week, where any
 * exercise can be swapped for an equivalent one. No field takes typing.
 */
export function TrainingWizardPage() {
  const token = useToken();
  const go = useNavigate();
  const queryClient = useQueryClient();
  const { bySlug } = useCatalog(token);
  const [step, setStep] = useState<Step>('goal');
  const [answers, setAnswers] = useState<Partial<PlanAnswersInput>>({});
  const [swaps, setSwaps] = useState<Swap[]>([]);
  const [swapping, setSwapping] = useState<Swap | null>(null);

  const complete = (
    answers.goal && answers.daysPerWeek && answers.sessionMinutes && answers.equipment
    && answers.level
  ) ? answers as PlanAnswersInput : null;
  const preview = useQuery({
    queryKey: ['trainer-preview', token, complete],
    queryFn: () => api.previewPlan(token, complete!),
    enabled: step === 'preview' && complete !== null,
  });
  const alternatives = useQuery({
    queryKey: ['trainer-alternatives', token, swapping?.slug, complete?.equipment],
    queryFn: () => api.planAlternatives(token, swapping!.slug, complete!.equipment),
    enabled: swapping !== null && complete !== null,
  });
  const save = useMutation({
    mutationFn: () => api.savePlan(token, { answers: complete!, swaps }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['trainer-plan', token] });
      await queryClient.invalidateQueries({ queryKey: ['trainer-today', token] });
      go('/treinos/plano');
    },
  });

  const index = step === 'preview' ? steps.length : steps.indexOf(step);
  const pick = <K extends keyof PlanAnswersInput>(key: K, value: PlanAnswersInput[K]) => {
    setAnswers((before) => ({ ...before, [key]: value }));
    setSwaps([]);
    setStep(index + 1 < steps.length ? steps[index + 1]! : 'preview');
  };
  const back = () => {
    if (index === 0) go('/treinos');
    else setStep(steps[index - 1]!);
  };
  const slugAt = (day: number, position: number, planned: string) => (
    swaps.find((swap) => swap.day === day && swap.position === position)?.slug ?? planned
  );

  const body = () => {
    switch (step) {
      case 'goal':
        return (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {trainerGoals.map((goal) => (
              <Tile key={goal} chosen={answers.goal === goal} onPick={() => pick('goal', goal)} testId={`goal-${goal}`}>
                <Figure entry={bySlug(goalFigure[goal])} className="h-24 w-full" still />
                <span className="text-base font-semibold">{goalText[goal].name}</span>
                <span className="text-sm text-muted">{goalText[goal].line}</span>
              </Tile>
            ))}
          </div>
        );
      case 'days':
        return (
          <div className="grid grid-cols-5 gap-2">
            {[2, 3, 4, 5, 6].map((days) => (
              <Tile key={days} chosen={answers.daysPerWeek === days} onPick={() => pick('daysPerWeek', days)} testId={`days-${days}`} className="items-center justify-center">
                <span className="text-3xl font-semibold tabular-nums">{days}</span>
                <span className="text-xs text-muted">{say('dias')}</span>
              </Tile>
            ))}
          </div>
        );
      case 'minutes':
        return (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {trainerSessionLengths.map((minutes) => (
              <Tile key={minutes} chosen={answers.sessionMinutes === minutes} onPick={() => pick('sessionMinutes', minutes)} testId={`minutes-${minutes}`} className="items-center justify-center">
                <span className="text-3xl font-semibold tabular-nums">{minutes}</span>
                <span className="text-xs text-muted">{say('minutos')}</span>
              </Tile>
            ))}
          </div>
        );
      case 'equipment':
        return (
          <div className="grid gap-3 sm:grid-cols-2">
            {trainerEquipment.map((equipment) => (
              <Tile key={equipment} chosen={answers.equipment === equipment} onPick={() => pick('equipment', equipment)} testId={`equipment-${equipment}`}>
                <Figure entry={bySlug(equipmentFigure[equipment])} className="h-20 w-full" still />
                <span className="text-base font-semibold">{equipmentText[equipment].name}</span>
                <span className="text-sm text-muted">{equipmentText[equipment].line}</span>
              </Tile>
            ))}
          </div>
        );
      case 'level':
        return (
          <div className="grid gap-3 sm:grid-cols-3">
            {trainerLevels.map((level) => (
              <Tile key={level} chosen={answers.level === level} onPick={() => pick('level', level)} testId={`level-${level}`}>
                <span className="text-base font-semibold">{levelText[level].name}</span>
                <span className="text-sm text-muted">{levelText[level].line}</span>
              </Tile>
            ))}
          </div>
        );
      default:
        if (preview.isPending) {
          return (
            <div role="status" aria-label={say('Montando a semana…')} className="grid gap-3 md:grid-cols-2">
              <span className="sr-only">{say('Montando a semana…')}</span>
              {[0, 1].map((key) => <Skeleton key={key} className="h-64 rounded-xl" />)}
            </div>
          );
        }
        return (
          <div className="space-y-4">
            <ol className="grid gap-3 md:grid-cols-2" data-testid="plan-preview">
              {preview.data?.days.map((day, dayIndex) => (
                <li key={day.label}>
                  <Card className="h-full p-4">
                    <h3 className="font-semibold">{day.label}</h3>
                    <ul className="mt-3 divide-y divide-border">
                      {day.lines.map((line, position) => {
                        const entry = bySlug(slugAt(dayIndex, position, line.slug));
                        return (
                          <li key={`${line.slug}-${position}`} className="flex items-center gap-3 py-2" data-testid={`preview-${dayIndex}-${position}`}>
                            <Figure entry={entry} className="h-14 w-14 shrink-0" still />
                            <div className="min-w-0 flex-1">
                              <p className="truncate font-medium">{entry?.name ?? line.slug}</p>
                              <p className="font-mono text-xs tabular-nums text-muted">
                                {line.setCount} × {reps(line.repLow, line.repHigh)}
                                {say(' · descanso ')}{clock(line.restSeconds)}
                              </p>
                            </div>
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label={`${say('Trocar ')}${entry?.name ?? say('exercício')}`}
                              data-testid={`swap-${dayIndex}-${position}`}
                              onClick={() => setSwapping({
                                day: dayIndex, position, slug: entry?.slug ?? line.slug,
                              })}
                            >
                              <Repeat2 /> {say('Trocar')}
                            </Button>
                          </li>
                        );
                      })}
                    </ul>
                  </Card>
                </li>
              ))}
            </ol>
            {save.isError ? <p role="alert" className="text-sm text-danger">{say('Não foi possível salvar o plano. Tente de novo.')}</p> : null}
            <p className="text-xs text-muted">
              {say('Plano sugerido por regras de treino a partir das suas respostas.')}
              {' '}{say('Não substitui a orientação de um profissional.')}
            </p>
            <Button size="lg" data-testid="use-plan" disabled={save.isPending} onClick={() => save.mutate()}>
              <Check /> {say('Usar este plano')}
            </Button>
          </div>
        );
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <TrainerNav />
      <PageHeader title={say('Novo plano')} description={`${say('Passo ')}${Math.min(index + 1, steps.length + 1)} de ${steps.length + 1}`} />
      <div aria-hidden className="flex gap-1">
        {[...steps, 'preview'].map((name, at) => (
          <span key={name} className={cn('h-1.5 flex-1 rounded-full', at <= index ? 'bg-primary' : 'bg-border')} />
        ))}
      </div>
      <section aria-labelledby="wizard-step" className="space-y-4">
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="icon" aria-label={say('Voltar')} data-testid="wizard-back" onClick={back}><ArrowLeft /></Button>
          <h2 id="wizard-step" className="text-xl font-semibold">{stepTitle[step]}</h2>
        </div>
        {body()}
      </section>
      <Dialog
        open={swapping !== null}
        onClose={() => setSwapping(null)}
        title={say('Trocar exercício')}
        description={say('Opções que trabalham o mesmo movimento e o mesmo músculo, com o seu equipamento.')}
        side
      >
        {alternatives.isPending ? <Skeleton className="h-40 w-full" /> : null}
        {alternatives.isError ? (
          <LoadFailed testId="alternatives-error" what={say('as opções')} onRetry={() => { void alternatives.refetch(); }} />
        ) : null}
        {alternatives.data?.length === 0 ? <p className="text-sm text-muted">{say('Este exercício não tem outra opção com o seu equipamento.')}</p> : null}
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
                    setSwaps((before) => [
                      ...before.filter((swap) => (
                        swap.day !== swapping.day || swap.position !== swapping.position
                      )),
                      { day: swapping.day, position: swapping.position, slug },
                    ]);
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
