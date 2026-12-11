import {
  type FormEvent, useCallback, useEffect, useState,
} from 'react';
import { Archive, Check, Rocket } from 'lucide-react';
import {
  Badge, Button, Field, Input, PageHeader, Panel, TBody, TD, TH, THead, TR, Table,
} from '@x-nurse/ui';
import {
  ApiFailure, type AdminExercise, type AdminProgram,
} from '@x-nurse/contracts';
import { api } from '../api';
import { useOfficeSession } from '../session';
import { canWriteCatalog } from './catalog';

const confirmable = ['title', 'days'] as const;

/** The Portuguese badge label for the public training launch state. */
function launchLabel(launched: boolean | null): string {
  if (launched === null) {
    return 'carregando…';
  }
  return launched ? 'no ar' : 'fora do ar';
}

/** The Portuguese explanation of what the public launch switch governs (XNU-125). */
const launchScope = 'Este interruptor é o lançamento público das páginas de exercícios e programas de treino e das fichas de alimentos: um único controle para os dois domínios.';

/** The Portuguese description of the current public launch effects (XNU-125). */
function launchEffects(launched: boolean | null): string {
  if (launched === null) {
    return '';
  }
  return launched
    ? 'No ar: cada página pública mostra apenas os campos confirmados pelo operador. Exercício, programa ou alimento sem nenhum campo confirmado não é encontrado nem listado; as páginas confirmadas podem ser indexadas.'
    : 'Fora do ar: as páginas públicas de treino e de alimentos abrem sem login, com noindex, fora do mapa do site, e cada valor aparece identificado (confirmado, estimativa, conflito, lacuna e outros).';
}

/** The Portuguese consequence of pressing the toggle, stated before confirmation (XNU-125). */
function launchConfirmHint(launched: boolean | null): string {
  if (launched === null) {
    return '';
  }
  return launched
    ? 'Ao tirar do ar, treinos e alimentos voltam a abrir sem login com noindex e todos os valores identificados.'
    : 'Ao colocar no ar, treinos e alimentos passam a exibir somente os campos confirmados; página sem nenhum campo confirmado deixa de existir para o visitante.';
}

/** The Portuguese message for a refused training call. */
function trainingFailure(failure: unknown): string {
  const code = failure instanceof ApiFailure ? failure.code : 'unexpected';
  const messages: Record<string, string> = {
    role_denied: 'Seu papel não permite esta ação.',
    session_ended: 'Sua sessão terminou. Entre de novo.',
    validation_failed: 'Revise os campos destacados.',
    not_found: 'Item não encontrado.',
    wrong_password: 'Senha incorreta.',
  };
  return messages[code] ?? 'Não foi possível concluir. Tente de novo.';
}

function LaunchSwitchCard({ onError, writer }: {
  onError: (message: string | null) => void;
  writer: boolean;
}) {
  const { session } = useOfficeSession();
  const [launched, setLaunched] = useState<boolean | null>(null);
  const [password, setPassword] = useState('');

  const load = useCallback(async () => {
    if (!session) {
      return;
    }
    try {
      setLaunched((await api.adminTrainingLaunch(session.token)).launched);
      onError(null);
    } catch (failure) {
      onError(trainingFailure(failure));
    }
  }, [session, onError]);
  useEffect(() => { void load(); }, [load]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!session || launched === null) {
      return;
    }
    try {
      setLaunched((await api.adminChangeTrainingLaunch(session.token, {
        password,
        launched: !launched,
      })).launched);
      setPassword('');
      onError(null);
    } catch (failure) {
      onError(trainingFailure(failure));
    }
  };

  return (
    <Panel title="Lançamento público" testId="launch-panel">
      <div className="px-5 pb-5">
        <p className="mb-3 text-sm" data-testid="launch-scope">
          {launchScope}
        </p>
        <p className="mb-3 text-sm">
          Estado:{' '}
          <Badge variant={launched ? 'success' : 'secondary'} data-testid="launch-state">
            {launchLabel(launched)}
          </Badge>
        </p>
        {launched !== null && (
          <p className="mb-3 text-sm" data-testid="launch-effects">
            {launchEffects(launched)}
          </p>
        )}
        {writer ? (
          <p className="mb-3 text-sm" data-testid="launch-confirm-hint">
            {launchConfirmHint(launched)}
          </p>
        ) : null}
        {writer ? (
        <form onSubmit={submit} className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
          <Field label="Confirme com sua senha de operador" >
            {(id) => (
              <Input
                id={id}
                name="password"
                type="password"
                required
                data-testid="launch-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            )}
          </Field>
          <Button type="submit" variant="secondary" data-testid="launch-toggle" disabled={launched === null}>
            <Rocket /> {launched ? 'Tirar do ar' : 'Colocar no ar'}
          </Button>
        </form>
        ) : null}
      </div>
    </Panel>
  );
}

function ProgramRow({
  program, onChanged, onError, writer,
}: {
  writer: boolean;
  program: AdminProgram;
  onChanged: () => void;
  onError: (message: string | null) => void;
}) {
  const { session } = useOfficeSession();
  const [title, setTitle] = useState(program.title);
  const run = async (action: () => Promise<unknown>) => {
    try {
      await action();
      onError(null);
      onChanged();
    } catch (failure) {
      onError(trainingFailure(failure));
    }
  };
  const toggleField = (field: string, checked: boolean) => {
    const next = checked
      ? [...new Set([...program.confirmedFields, field])]
      : program.confirmedFields.filter((name) => name !== field);
    void run(() => api.adminConfirmTrainingProgram(session!.token, program.id, next));
  };

  return (
    <TR data-testid={`admin-program-${program.id}`}>
      <TD>
        <Input
          aria-label="Título do programa"
          readOnly={!writer}
          data-testid={`program-title-${program.id}`}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
        />
        <p className="mt-1 font-mono text-xs text-subtle">
          {program.sourceKey} · {program.externalId}
        </p>
      </TD>
      <TD className="text-muted">{program.days.length} dias</TD>
      <TD>
        <div className="flex flex-col gap-1 text-xs">
          {confirmable.map((field) => (
            <label key={field} className="flex items-center gap-2">
              <input
                type="checkbox"
                data-testid={`confirm-${field}-${program.id}`}
                checked={program.confirmedFields.includes(field)}
                disabled={!writer}
                onChange={(event) => toggleField(field, event.target.checked)}
              />
              {field === 'title' ? 'título confirmado' : 'estrutura confirmada'}
            </label>
          ))}
        </div>
      </TD>
      <TD>
        {program.retiredAt
          ? <Badge variant="secondary">aposentado</Badge>
          : <Badge variant="success">ativo</Badge>}
        {program.operatorEditedAt ? <Badge variant="info">editado</Badge> : null}
      </TD>
      {writer ? (
      <TD>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="outline"
            data-testid={`save-program-${program.id}`}
            disabled={title === program.title || !title.trim() || program.retiredAt !== null}
            onClick={() => void run(
              () => api.adminEditTrainingProgram(session!.token, program.id, { title }),
            )}
          >
            <Check /> Salvar
          </Button>
          {program.retiredAt === null ? (
            <Button
              size="sm"
              variant="ghost"
              data-testid={`retire-program-${program.id}`}
              onClick={() => void run(
                () => api.adminRetireTrainingProgram(session!.token, program.id),
              )}
            >
              <Archive /> Aposentar
            </Button>
          ) : null}
        </div>
      </TD>
      ) : null}
    </TR>
  );
}

function ExerciseRow({
  exercise, onChanged, onError, writer,
}: {
  writer: boolean;
  exercise: AdminExercise;
  onChanged: () => void;
  onError: (message: string | null) => void;
}) {
  const { session } = useOfficeSession();
  const [muscle, setMuscle] = useState(exercise.primaryMuscle ?? '');
  const [equipment, setEquipment] = useState(exercise.equipment ?? '');
  const run = async (action: () => Promise<unknown>) => {
    try {
      await action();
      onError(null);
      onChanged();
    } catch (failure) {
      onError(trainingFailure(failure));
    }
  };

  return (
    <TR data-testid={`admin-exercise-${exercise.id}`}>
      <TD>
        <p className="font-medium">{exercise.name}</p>
        <p className="font-mono text-xs text-subtle">{exercise.normalizedName}</p>
      </TD>
      <TD>
        <Input
          aria-label="Músculo principal"
          readOnly={!writer}
          data-testid={`muscle-${exercise.id}`}
          value={muscle}
          onChange={(event) => setMuscle(event.target.value)}
        />
        <div className="mt-1 flex gap-1">
          {exercise.muscleConfirmed ? <Badge variant="success">confirmado</Badge> : null}
          {exercise.conflictingMuscle ? (
            <Badge variant="warning">conflito: {exercise.conflictingMuscle}</Badge>
          ) : null}
        </div>
      </TD>
      <TD>
        <Input
          aria-label="Equipamento"
          readOnly={!writer}
          data-testid={`equipment-${exercise.id}`}
          value={equipment}
          onChange={(event) => setEquipment(event.target.value)}
        />
      </TD>
      <TD>
        {exercise.retiredAt
          ? <Badge variant="secondary">aposentado</Badge>
          : <Badge variant="success">ativo</Badge>}
      </TD>
      {writer ? (
      <TD>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="outline"
            data-testid={`save-exercise-${exercise.id}`}
            disabled={exercise.retiredAt !== null}
            onClick={() => void run(() => api.adminEditTrainingExercise(
              session!.token,
              exercise.id,
              {
                primaryMuscle: muscle.trim() || null,
                equipment: equipment.trim() || null,
              },
            ))}
          >
            <Check /> Salvar
          </Button>
          {exercise.retiredAt === null ? (
            <Button
              size="sm"
              variant="ghost"
              data-testid={`retire-exercise-${exercise.id}`}
              onClick={() => void run(
                () => api.adminRetireTrainingExercise(session!.token, exercise.id),
              )}
            >
              <Archive /> Aposentar
            </Button>
          ) : null}
        </div>
      </TD>
      ) : null}
    </TR>
  );
}

/** Training backoffice (007): program/exercise provenance, confirmations, and the launch switch. */
export function TrainingAdminPage() {
  const { session } = useOfficeSession();
  const [programs, setPrograms] = useState<AdminProgram[] | null>(null);
  const [exercises, setExercises] = useState<AdminExercise[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!session) {
      return;
    }
    try {
      const [programList, exerciseList] = await Promise.all([
        api.adminTrainingPrograms(session.token),
        api.adminTrainingExercises(session.token),
      ]);
      setPrograms(programList);
      setExercises(exerciseList);
      setError(null);
    } catch (failure) {
      setError(trainingFailure(failure));
    }
  }, [session]);
  useEffect(() => { void load(); }, [load]);

  const writer = canWriteCatalog(session?.roles ?? []);
  return (
    <div className="space-y-6">
      <PageHeader
        title="Treinos"
        description="Programas e exercícios importados, confirmação de campos e publicação."
      />
      {error ? (
        <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">
          {error}
        </p>
      ) : null}
      {writer ? null : (
        <p className="rounded-lg border border-border bg-surface p-3 text-sm text-muted" data-testid="training-read-only">
          Seu papel lê os treinos, mas não os altera.
        </p>
      )}
      <LaunchSwitchCard onError={setError} writer={writer} />
      <Panel title="Programas importados">
        <Table>
          <THead>
            <TR>
              <TH>Programa</TH>
              <TH>Estrutura</TH>
              <TH>Confirmações</TH>
              <TH>Estado</TH>
              {writer ? <TH>Ações</TH> : null}
            </TR>
          </THead>
          <TBody>
            {(programs ?? []).map((program) => (
              <ProgramRow
                key={`${program.id}-${program.operatorEditedAt ?? 'base'}-${program.confirmedFields.join()}`}
                program={program}
                onChanged={() => { void load(); }}
                onError={setError}
                writer={writer}
              />
            ))}
          </TBody>
        </Table>
        {programs?.length === 0 ? (
          <p className="px-5 pb-5 text-sm text-subtle">Nenhum programa importado ainda.</p>
        ) : null}
      </Panel>
      <Panel title="Biblioteca de exercícios">
        <Table>
          <THead>
            <TR>
              <TH>Exercício</TH>
              <TH>Músculo principal</TH>
              <TH>Equipamento</TH>
              <TH>Estado</TH>
              {writer ? <TH>Ações</TH> : null}
            </TR>
          </THead>
          <TBody>
            {(exercises ?? []).map((exercise) => (
              <ExerciseRow
                key={`${exercise.id}-${exercise.retiredAt ?? 'ativo'}`}
                exercise={exercise}
                onChanged={() => { void load(); }}
                onError={setError}
                writer={writer}
              />
            ))}
          </TBody>
        </Table>
        {exercises?.length === 0 ? (
          <p className="px-5 pb-5 text-sm text-subtle">Nenhum exercício importado ainda.</p>
        ) : null}
      </Panel>
    </div>
  );
}
