import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router';
import {
  ArrowDown, ArrowUp, Plus, Trash2,
} from 'lucide-react';
import type { RoutineInput } from '@x-nurse/contracts';
import {
  Badge, Button, Card, PageHeader,
} from '@x-nurse/ui';
import { api } from '../api';
import { kg, useToken } from './training-hooks';
import {
  Chips, Figure, Picker, Stepper, TrainerNav, clock, useCatalog,
} from './training/kit';
import { say, spokenTree } from '../say';

type LineDraft = {
  key: number;
  exerciseName: string;
  setCount: number;
  repLow: number;
  repHigh: number;
  restSeconds: number;
  targetLoadKg: number | null;
};
/** A day being edited; a day read from the plan keeps its own label. */
type DayDraft = { key: number; label?: string; lines: LineDraft[] };

const titles = spokenTree(['Minha rotina', 'Rotina de força', 'Rotina de hipertrofia', 'Rotina em casa', 'Rotina rápida']);
const letters = 'ABCDEFGHIJKLMN';
let nextKey = 0;
const key = () => { nextKey += 1; return nextKey; };

/**
 * Routine editor (007/FR-002, 016/FR-009): exercises come from the catalog and every number from a
 * stepper; the name and the day labels are chosen, never typed.
 */
export function TrainingRoutinePage() {
  const token = useToken();
  const go = useNavigate();
  const { id = 'nova' } = useParams();
  const isNew = id === 'nova';
  const queryClient = useQueryClient();
  const { byName } = useCatalog(token);
  const existing = useQuery({
    queryKey: ['training-routine', token, id],
    queryFn: () => api.trainingRoutine(token, id),
    enabled: !isNew,
  });
  const [title, setTitle] = useState(titles[0]!);
  const [days, setDays] = useState<DayDraft[]>([{ key: key(), lines: [] }]);
  const [picking, setPicking] = useState<number | null>(null);

  useEffect(() => {
    if (!existing.data) return;
    setTitle(existing.data.title);
    setDays(existing.data.days.map((day) => ({
      key: key(),
      label: day.label,
      lines: day.lines.map((line) => ({
        key: key(),
        exerciseName: line.exerciseName,
        setCount: line.setCount,
        repLow: line.repLow,
        repHigh: line.repHigh,
        restSeconds: line.restSeconds ?? 90,
        targetLoadKg: line.targetLoadKg,
      })),
    })));
  }, [existing.data]);

  const save = useMutation({
    mutationFn: (input: RoutineInput) => (isNew
      ? api.createRoutine(token, input)
      : api.updateRoutine(token, id, input)),
    onSuccess: async () => {
      await Promise.all(['training-routines', 'trainer-plans', 'trainer-plan', 'trainer-today', 'training-routine']
        .map((name) => queryClient.invalidateQueries({ queryKey: [name, token] })));
      go('/treinos/plano');
    },
  });
  const input: RoutineInput | null = days.length > 0 && days.every((day) => day.lines.length > 0)
    ? {
      title,
      days: days.map((day, at) => ({
        label: day.label ?? `${say('Dia ')}${letters[at]}`,
        lines: day.lines.map((line) => ({
          exerciseName: line.exerciseName,
          setCount: line.setCount,
          repLow: line.repLow,
          repHigh: Math.max(line.repLow, line.repHigh),
          restSeconds: line.restSeconds,
        })),
      })),
    }
    : null;
  const patchLine = (dayKey: number, lineKey: number, patch: Partial<LineDraft>) => {
    setDays((current) => current.map((day) => (day.key !== dayKey ? day : {
      ...day,
      lines: day.lines.map((line) => (line.key === lineKey ? { ...line, ...patch } : line)),
    })));
  };
  const moveLine = (dayKey: number, from: number, to: number) => {
    setDays((current) => current.map((day) => {
      if (day.key !== dayKey || to < 0 || to >= day.lines.length) return day;
      const lines = [...day.lines];
      const [moved] = lines.splice(from, 1);
      lines.splice(to, 0, moved!);
      return { ...day, lines };
    }));
  };
  const chosenTitles = titles.includes(title) ? titles : [title, ...titles];

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <TrainerNav />
      <PageHeader
        title={isNew ? say('Nova rotina') : say('Editar rotina')}
        actions={(
          <Button data-testid="save-routine" disabled={input === null || save.isPending} onClick={() => { if (input) save.mutate(input); }}>
            {say('Salvar rotina')}
          </Button>
        )}
      />
      {!isNew && existing.isPending ? <p role="status" className="text-sm text-subtle">{say('Carregando…')}</p> : null}
      {save.isError ? <p role="alert" className="text-sm text-danger">{say('Não foi possível salvar. Tente de novo.')}</p> : null}
      <Card className="space-y-2 p-4">
        <p className="text-sm font-medium">{say('Nome da rotina')}</p>
        <Chips label={say('Nome da rotina')} testId="routine-title" options={chosenTitles.map((name) => ({ id: name, name }))} value={title} onChange={setTitle} />
      </Card>
      {days.map((day, dayIndex) => (
        <Card key={day.key} className="space-y-3 p-4" data-testid={`day-${dayIndex}`}>
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-lg font-semibold" data-testid={`day-${dayIndex}-label`}>{day.label ?? `${say('Dia ')}${letters[dayIndex]}`}</h2>
            <Button variant="ghost" size="icon" aria-label={`${say('Remover o dia ')}${letters[dayIndex]}`} disabled={days.length === 1} onClick={() => setDays((current) => current.filter((one) => one.key !== day.key))}><Trash2 /></Button>
          </div>
          {day.lines.length === 0 ? <p className="text-sm text-muted">{say('Escolha os exercícios deste dia no catálogo.')}</p> : null}
          <ul className="divide-y divide-border">
            {day.lines.map((line, lineIndex) => (
              <li key={line.key} className="grid gap-3 py-3 sm:grid-cols-[5rem_1fr]" data-testid={`day-${dayIndex}-line-${lineIndex}`}>
                <Figure entry={byName(line.exerciseName)} className="h-20 w-20" still />
                <div className="min-w-0 space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm text-primary">{lineIndex + 1}</span>
                    <h3 className="font-semibold">{line.exerciseName}</h3>
                    {line.targetLoadKg !== null ? <Badge variant="info">{'alvo'} {kg(line.targetLoadKg)}</Badge> : null}
                    <span className="ml-auto flex gap-1">
                      <Button variant="ghost" size="icon" aria-label={`${say('Subir ')}${line.exerciseName}`} disabled={lineIndex === 0} onClick={() => moveLine(day.key, lineIndex, lineIndex - 1)}><ArrowUp /></Button>
                      <Button variant="ghost" size="icon" aria-label={`${say('Descer ')}${line.exerciseName}`} disabled={lineIndex === day.lines.length - 1} onClick={() => moveLine(day.key, lineIndex, lineIndex + 1)}><ArrowDown /></Button>
                      <Button variant="ghost" size="icon" aria-label={`${say('Remover ')}${line.exerciseName}`} onClick={() => setDays((current) => current.map((one) => (one.key === day.key ? { ...one, lines: one.lines.filter((other) => other.key !== line.key) } : one)))}><Trash2 /></Button>
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-4">
                    <Stepper label={say('Séries')} value={line.setCount} min={1} max={10} onChange={(value) => patchLine(day.key, line.key, { setCount: value })} testId={`line-${dayIndex}-${lineIndex}-sets`} />
                    <Stepper label={say('Repetições mínimas')} value={line.repLow} min={1} max={50} onChange={(value) => patchLine(day.key, line.key, { repLow: value, repHigh: Math.max(value, line.repHigh) })} testId={`line-${dayIndex}-${lineIndex}-rep-low`} />
                    <Stepper label={say('Repetições máximas')} value={line.repHigh} min={line.repLow} max={50} onChange={(value) => patchLine(day.key, line.key, { repHigh: value })} testId={`line-${dayIndex}-${lineIndex}-rep-high`} />
                    <Stepper label={say('Descanso')} value={line.restSeconds} step={15} min={0} max={600} format={clock} onChange={(value) => patchLine(day.key, line.key, { restSeconds: value })} testId={`line-${dayIndex}-${lineIndex}-rest`} />
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <Button variant="outline" size="sm" data-testid={`day-${dayIndex}-add-line`} onClick={() => setPicking(day.key)}>
            <Plus /> {say('Adicionar exercício')}
          </Button>
        </Card>
      ))}
      <Button variant="outline" data-testid="add-day" disabled={days.length >= 14} onClick={() => setDays((current) => [...current, { key: key(), lines: [] }])}>
        <Plus /> {say('Adicionar dia')}
      </Button>
      <Picker
        open={picking !== null}
        onClose={() => setPicking(null)}
        onPick={(entry) => setDays((current) => current.map((day) => (day.key === picking ? {
          ...day,
          lines: [...day.lines, {
            key: key(),
            exerciseName: entry.name,
            setCount: 3,
            repLow: 8,
            repHigh: 12,
            restSeconds: 90,
            targetLoadKg: null,
          }],
        } : day)))}
      />
    </div>
  );
}
