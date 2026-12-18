import { useEffect, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router';
import { Plus, Trash2 } from 'lucide-react';
import type { DayInput, LineInput, RoutineInput } from '@x-nurse/contracts';
import {
  Button, Card, CardContent, CardHeader, CardTitle, Input, Label, PageHeader,
} from '@x-nurse/ui';
import { api } from '../api';
import { PlateCredit } from '../anatomy-plate';
import { ExerciseFigure, exerciseFacts } from '../training-station';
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

type LineDraft = {
  exerciseName: string;
  setCount: string;
  repLow: string;
  repHigh: string;
  restSeconds: string;
  targetLoadKg: number | null;
};

type DayDraft = { label: string; lines: LineDraft[] };

type RoutineDraft = { title: string; days: DayDraft[] };

const blankLine = (): LineDraft => ({
  exerciseName: '',
  setCount: '',
  repLow: '',
  repHigh: '',
  restSeconds: '',
  targetLoadKg: null,
});

const blankDay = (): DayDraft => ({ label: '', lines: [blankLine()] });

function wholeNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/u.test(trimmed)) {
    return null;
  }
  return Number(trimmed);
}

function lineInput(line: LineDraft): LineInput | null {
  const setCount = wholeNumber(line.setCount);
  const repLow = wholeNumber(line.repLow);
  const repHigh = wholeNumber(line.repHigh);
  const restBlank = line.restSeconds.trim() === '';
  const restSeconds = restBlank ? null : wholeNumber(line.restSeconds);
  const named = line.exerciseName.trim().length > 0;
  const setsOk = setCount !== null && setCount >= 1 && setCount <= 40;
  const rangeOk = repLow !== null && repHigh !== null
    && repLow >= 1 && repLow <= 100
    && repHigh >= 1 && repHigh <= 100
    && repLow <= repHigh;
  const restOk = restBlank || (restSeconds !== null && restSeconds <= 3600);
  if (!named || !setsOk || !rangeOk || !restOk) {
    return null;
  }
  if (setCount === null || repLow === null || repHigh === null) {
    return null;
  }
  return {
    exerciseName: line.exerciseName.trim(),
    setCount,
    repLow,
    repHigh,
    restSeconds,
  };
}

function routineFrom(draft: RoutineDraft): RoutineInput | null {
  if (draft.title.trim().length === 0 || draft.days.length === 0) {
    return null;
  }
  const days = draft.days.map((day): DayInput | null => {
    const lines = day.lines.map(lineInput);
    const unnamed = day.label.trim().length === 0 || day.lines.length === 0;
    if (unnamed || lines.some((line) => line === null)) {
      return null;
    }
    return {
      label: day.label.trim(),
      lines: lines.filter((line): line is LineInput => line !== null),
    };
  });
  if (days.some((day) => day === null)) {
    return null;
  }
  return {
    title: draft.title.trim(),
    days: days.filter((day): day is DayInput => day !== null),
  };
}

function exerciseLabel(line: LineDraft, position: number): string {
  const name = line.exerciseName.trim();
  return name.length > 0 ? name : `exercício ${position}`;
}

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
  const catalog = useQuery({
    queryKey: ['public-exercises'],
    queryFn: () => api.publicExerciseCatalog(),
  });
  const [draft, setDraft] = useState<RoutineDraft>({ title: '', days: [blankDay()] });

  useEffect(() => {
    if (existing.data) {
      setDraft({
        title: existing.data.title,
        days: existing.data.days.map((day) => ({
          label: day.label,
          lines: day.lines.map((line) => ({
            exerciseName: line.exerciseName,
            setCount: String(line.setCount),
            repLow: String(line.repLow),
            repHigh: String(line.repHigh),
            restSeconds: line.restSeconds === null ? '' : String(line.restSeconds),
            targetLoadKg: line.targetLoadKg,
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

  const patchDay = (index: number, patch: Partial<DayDraft>) => {
    setDraft((current) => ({
      ...current,
      days: current.days.map((day, at) => (at === index ? { ...day, ...patch } : day)),
    }));
  };
  const patchLine = (dayIndex: number, lineIndex: number, patch: Partial<LineDraft>) => {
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
  const moveLine = (dayIndex: number, lineIndex: number, direction: -1 | 1) => {
    setDraft((current) => ({
      ...current,
      days: current.days.map((day, at) => {
        if (at !== dayIndex) {
          return day;
        }
        const next = lineIndex + direction;
        if (next < 0 || next >= day.lines.length) {
          return day;
        }
        return {
          ...day,
          lines: day.lines.map((line, index) => {
            if (index === lineIndex) {
              return day.lines[next] ?? line;
            }
            if (index === next) {
              return day.lines[lineIndex] ?? line;
            }
            return line;
          }),
        };
      }),
    }));
  };

  const input = routineFrom(draft);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader
        title={isNew ? 'Nova rotina' : 'Editar rotina'}
        actions={(
          <Button
            data-testid="save-routine"
            disabled={input === null || save.isPending}
            onClick={() => {
              if (input) {
                save.mutate(input);
              }
            }}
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
            {day.lines.map((line, lineIndex) => {
              const position = lineIndex + 1;
              const exercise = exerciseLabel(line, position);
              const facts = exerciseFacts(catalog.data, line.exerciseName);
              const field = (name: string) => `line-${dayIndex}-${lineIndex}-${name}`;
              return (
                <div
                  key={lineIndex}
                  data-testid={`day-${dayIndex}-line-${lineIndex}`}
                  className="space-y-4 rounded-xl border border-border bg-card p-4"
                >
                  <ExerciseFigure facts={facts} sets={wholeNumber(line.setCount)} />
                  <div className="min-w-0 space-y-4">
                    <div className="flex flex-wrap items-end justify-between gap-3">
                      <div className="flex min-w-0 flex-1 items-end gap-3">
                        <span className="pb-2 font-mono text-lg font-semibold tabular-nums text-primary">{position}</span>
                        <div className="min-w-0 flex-1 space-y-1">
                          <LineField id={field('exercise')} label="Exercício">
                            <Input
                              id={field('exercise')}
                              className="text-base font-medium"
                              value={line.exerciseName}
                              onChange={(event) => patchLine(
                                dayIndex,
                                lineIndex,
                                { exerciseName: event.target.value },
                              )}
                            />
                          </LineField>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Subir ${exercise}`}
                          disabled={lineIndex === 0}
                          onClick={() => moveLine(dayIndex, lineIndex, -1)}
                        >
                          Subir
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Descer ${exercise}`}
                          disabled={lineIndex === day.lines.length - 1}
                          onClick={() => moveLine(dayIndex, lineIndex, 1)}
                        >
                          Descer
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Remover ${exercise}`}
                          onClick={() => patchDay(dayIndex, {
                            lines: day.lines.filter((_, at) => at !== lineIndex),
                          })}
                        >
                          Remover
                        </Button>
                      </div>
                    </div>
                    <div className="grid grid-cols-[repeat(auto-fit,minmax(7rem,1fr))] gap-2">
                    <LineField id={field('sets')} label="Séries">
                      <Input
                        id={field('sets')}
                        className="text-center font-mono text-lg"
                        type="number"
                        min={1}
                        value={line.setCount}
                        onChange={(event) => patchLine(dayIndex, lineIndex, {
                          setCount: event.target.value,
                        })}
                      />
                    </LineField>
                    <LineField id={field('rep-low')} label="Repetições mínimas">
                      <Input
                        id={field('rep-low')}
                        className="text-center font-mono text-lg"
                        type="number"
                        min={1}
                        value={line.repLow}
                        onChange={(event) => patchLine(dayIndex, lineIndex, {
                          repLow: event.target.value,
                        })}
                      />
                    </LineField>
                    <LineField id={field('rep-high')} label="Repetições máximas">
                      <Input
                        id={field('rep-high')}
                        className="text-center font-mono text-lg"
                        type="number"
                        min={1}
                        value={line.repHigh}
                        onChange={(event) => patchLine(dayIndex, lineIndex, {
                          repHigh: event.target.value,
                        })}
                      />
                    </LineField>
                    <LineField id={field('rest')} label="Descanso em segundos">
                      <Input
                        id={field('rest')}
                        className="text-center font-mono text-lg"
                        type="number"
                        min={0}
                        value={line.restSeconds}
                        onChange={(event) => patchLine(dayIndex, lineIndex, {
                          restSeconds: event.target.value,
                        })}
                      />
                    </LineField>
                  </div>
                    {line.targetLoadKg !== null ? (
                      <div className="space-y-1">
                        <p className="text-xs text-muted">Carga alvo</p>
                        <p className="font-mono text-lg tabular-nums">{kg(line.targetLoadKg)}</p>
                      </div>
                    ) : null}
                  </div>
                </div>
              );
            })}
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
          days: [...current.days, blankDay()],
        }))}
      >
        <Plus /> Adicionar dia
      </Button>
      <PlateCredit />
    </div>
  );
}
