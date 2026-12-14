import { useEffect, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router';
import { Plus, Trash2 } from 'lucide-react';
import type { DayInput, LineInput, RoutineInput } from '@x-nurse/contracts';
import {
  Button, Card, CardContent, CardHeader, CardTitle, Input, Label, PageHeader,
} from '@x-nurse/ui';
import { api } from '../api';
import { kg, useToken } from './training-hooks';

/** A routine line control with a visible label above it (XNU-106, 007/NFR-004). */
function LineField({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div className="space-y-1">
      <Label htmlFor={id} className="text-xs text-muted">{label}</Label>
      {children}
    </div>
  );
}

const blankLine = (): LineInput => ({
  exerciseName: '', setCount: 3, repLow: 8, repHigh: 12, restSeconds: 90,
});

/** Routine editor (007): create or edit a member routine, day by day, line by line. */
export function TrainingRoutinePage() {
  const token = useToken();
  const go = useNavigate();
  const { id = 'nova' } = useParams();
  const isNew = id === 'nova';
  const queryClient = useQueryClient();
  const existing = useQuery({
    queryKey: ['training-routine', token, id],
    queryFn: () => api.trainingRoutine(token, id),
    enabled: !isNew,
  });
  // A new routine starts with one blank day and one blank line, ready to fill in.
  const [draft, setDraft] = useState<RoutineInput>({ title: '', days: [{ label: '', lines: [blankLine()] }] });

  useEffect(() => {
    if (existing.data) {
      setDraft({
        title: existing.data.title,
        days: existing.data.days.map((day) => ({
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
    }
  }, [existing.data]);

  const save = useMutation({
    mutationFn: (input: RoutineInput) => (isNew
      ? api.createRoutine(token, input)
      : api.updateRoutine(token, id, input)),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['training-routines', token] });
      go('/treinos');
    },
  });

  const patchDay = (index: number, patch: Partial<DayInput>) => {
    setDraft((current) => ({
      ...current,
      days: current.days.map((day, at) => (at === index ? { ...day, ...patch } : day)),
    }));
  };
  const patchLine = (dayIndex: number, lineIndex: number, patch: Partial<LineInput>) => {
    setDraft((current) => ({
      ...current,
      days: current.days.map((day, at) => (at === dayIndex
        ? {
          ...day,
          lines: day.lines.map((line, lineAt) => (
            lineAt === lineIndex ? { ...line, ...patch } : line
          )),
        }
        : day)),
    }));
  };
  const numberOr = (raw: string, fallback: number): number => {
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : fallback;
  };

  const valid = draft.title.trim().length > 0
    && draft.days.length > 0
    && draft.days.every((day) => day.label.trim().length > 0
      && day.lines.length > 0
      && day.lines.every((line) => line.exerciseName.trim().length > 0));

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader
        title={isNew ? 'Nova rotina' : 'Editar rotina'}
        description="Monte os dias e as séries-alvo de cada exercício."
        actions={(
          <Button
            data-testid="save-routine"
            disabled={!valid || save.isPending}
            onClick={() => save.mutate(draft)}
          >
            Salvar rotina
          </Button>
        )}
      />
      {!isNew && existing.isPending ? <p role="status" className="text-sm text-subtle">Carregando…</p> : null}
      {save.isError ? <p role="alert" className="text-sm text-danger">Não foi possível salvar. Revise os campos.</p> : null}

      <Card>
        <CardHeader><CardTitle>Nome da rotina</CardTitle></CardHeader>
        <CardContent>
          <Label htmlFor="routine-title">Nome da rotina</Label>
          <Input
            id="routine-title"
            data-testid="routine-title"
            value={draft.title}
            placeholder="Ex.: Força segunda e quinta"
            onChange={(event) => setDraft((current) => ({ ...current, title: event.target.value }))}
          />
        </CardContent>
      </Card>

      {draft.days.map((day, dayIndex) => (
        <Card key={dayIndex} data-testid={`day-${dayIndex}`}>
          <CardHeader className="flex-row items-center justify-between gap-3">
            <div className="min-w-0 flex-1 space-y-1">
              <Label htmlFor={`day-${dayIndex}-label`}>Nome do dia</Label>
              <Input
                id={`day-${dayIndex}-label`}
                data-testid={`day-${dayIndex}-label`}
                value={day.label}
                onChange={(event) => patchDay(dayIndex, { label: event.target.value })}
              />
            </div>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Remover dia"
              onClick={() => setDraft((current) => ({
                ...current,
                days: current.days.filter((_, at) => at !== dayIndex),
              }))}
            >
              <Trash2 />
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {day.lines.map((line, lineIndex) => (
              <div
                key={lineIndex}
                data-testid={`day-${dayIndex}-line-${lineIndex}`}
                className="grid gap-2 rounded-lg border border-border p-3 md:grid-cols-[2fr_repeat(4,1fr)_auto]"
              >
                <LineField id={`line-${dayIndex}-${lineIndex}-exercise`} label="Exercício">
                  <Input
                    id={`line-${dayIndex}-${lineIndex}-exercise`}
                    value={line.exerciseName}
                    placeholder="Exercício"
                    onChange={(event) => patchLine(
                      dayIndex,
                      lineIndex,
                      { exerciseName: event.target.value },
                    )}
                  />
                </LineField>
                <LineField id={`line-${dayIndex}-${lineIndex}-sets`} label="Séries">
                  <Input
                    id={`line-${dayIndex}-${lineIndex}-sets`}
                    type="number"
                    min={1}
                    value={line.setCount}
                    onChange={(event) => patchLine(dayIndex, lineIndex, {
                      setCount: numberOr(event.target.value, line.setCount),
                    })}
                  />
                </LineField>
                <LineField id={`line-${dayIndex}-${lineIndex}-rep-low`} label="Repetições mínimas">
                  <Input
                    id={`line-${dayIndex}-${lineIndex}-rep-low`}
                    type="number"
                    min={1}
                    value={line.repLow}
                    onChange={(event) => patchLine(dayIndex, lineIndex, {
                      repLow: numberOr(event.target.value, line.repLow),
                    })}
                  />
                </LineField>
                <LineField id={`line-${dayIndex}-${lineIndex}-rep-high`} label="Repetições máximas">
                  <Input
                    id={`line-${dayIndex}-${lineIndex}-rep-high`}
                    type="number"
                    min={1}
                    value={line.repHigh}
                    onChange={(event) => patchLine(dayIndex, lineIndex, {
                      repHigh: numberOr(event.target.value, line.repHigh),
                    })}
                  />
                </LineField>
                <LineField id={`line-${dayIndex}-${lineIndex}-rest`} label="Descanso em segundos">
                  <Input
                    id={`line-${dayIndex}-${lineIndex}-rest`}
                    type="number"
                    min={0}
                    value={line.restSeconds ?? ''}
                    placeholder="Descanso (s)"
                    onChange={(event) => patchLine(dayIndex, lineIndex, {
                      restSeconds: event.target.value === '' ? null : numberOr(event.target.value, 0),
                    })}
                  />
                </LineField>
                <Button
                  variant="ghost"
                  size="icon"
                  className="self-end"
                  aria-label="Remover exercício"
                  onClick={() => patchDay(dayIndex, {
                    lines: day.lines.filter((_, at) => at !== lineIndex),
                  })}
                >
                  <Trash2 />
                </Button>
              </div>
            ))}
            <Button
              variant="outline"
              size="sm"
              data-testid={`day-${dayIndex}-add-line`}
              onClick={() => patchDay(dayIndex, { lines: [...day.lines, blankLine()] })}
            >
              <Plus /> Adicionar exercício
            </Button>
          </CardContent>
        </Card>
      ))}

      <Button
        variant="outline"
        data-testid="add-day"
        onClick={() => setDraft((current) => ({
          ...current,
          days: [...current.days, { label: `Dia ${current.days.length + 1}`, lines: [blankLine()] }],
        }))}
      >
        <Plus /> Adicionar dia
      </Button>

      {existing.data?.days.some((day) => day.lines.some((line) => line.targetLoadKg !== null)) ? (
        <p className="text-xs text-subtle">
          Cargas-alvo atuais: {existing.data.days.flatMap((day) => day.lines)
          .filter((line) => line.targetLoadKg !== null)
          .map((line) => `${line.exerciseName} ${kg(line.targetLoadKg ?? 0)}`)
          .join(' · ')}
        </p>
      ) : null}
    </div>
  );
}
