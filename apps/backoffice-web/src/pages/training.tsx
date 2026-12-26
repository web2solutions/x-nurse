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
import { useConfirmWrite } from '../confirm-write';
import { useLanguage } from '../language';
import { useOfficeSession } from '../session';
import { canWriteCatalog } from './catalog';

type Translate = (pt: string, en: string) => string;

const confirmable = ['title', 'days'] as const;

/** The badge label for the public training launch state, in the interface language. */
function launchLabel(launched: boolean | null, t: Translate): string {
  if (launched === null) {
    return t('carregando…', 'loading…');
  }
  return launched ? t('no ar', 'live') : t('fora do ar', 'not live');
}

/** The explanation of what the public launch switch governs (XNU-125). */
function launchScope(t: Translate): string {
  return t('Este interruptor é o lançamento público das páginas de exercícios e programas de treino e das fichas de alimentos: um único controle para os dois domínios.', 'This switch is the public launch of the exercise and training program pages and of the food sheets: a single control for the two domains.');
}

/** The description of the current public launch effects (XNU-125). */
function launchEffects(launched: boolean | null, t: Translate): string {
  if (launched === null) {
    return '';
  }
  return launched
    ? t('No ar: cada página pública mostra apenas os campos confirmados pelo operador. Exercício ou programa sem nenhum campo confirmado não é encontrado nem listado. Alimento sem nenhum campo confirmado abre e não é listado. As páginas confirmadas podem ser indexadas.', 'Live: each public page shows only the fields the operator confirmed. An exercise or program with no confirmed field is not found or listed. A food with no confirmed field opens and is not listed. Confirmed pages can be indexed.')
    : t('Fora do ar: as páginas públicas de treino e de alimentos abrem sem login, com noindex, fora do mapa do site, e cada valor aparece identificado (confirmado, estimativa, conflito, lacuna e outros).', 'Not live: the public training and food pages open without login, with noindex, outside the sitemap, and every value shows its label (confirmed, estimate, conflict, gap, and others).');
}

/** The consequence of pressing the toggle, stated before confirmation (XNU-125). */
function launchConfirmHint(launched: boolean | null, t: Translate): string {
  if (launched === null) {
    return '';
  }
  return launched
    ? t('Ao tirar do ar, treinos e alimentos voltam a abrir sem login com noindex e todos os valores identificados.', 'Taking it down makes training and food pages open again without login, with noindex and every value labeled.')
    : t('Ao colocar no ar, treinos e alimentos passam a exibir somente os campos confirmados. Exercício ou programa sem nenhum campo confirmado deixa de existir. Alimento sem nenhum campo confirmado abre e não é listado.', 'Going live makes training and food pages show only confirmed fields. An exercise or program with no confirmed field stops existing. A food with no confirmed field opens and is not listed.');
}

/** The message for a refused training call, in the interface language. */
function trainingFailure(failure: unknown, t: Translate): string {
  const code = failure instanceof ApiFailure ? failure.code : 'unexpected';
  const messages: Record<string, string> = {
    role_denied: t('Seu papel não permite esta ação.', 'Your role does not allow this action.'),
    session_ended: t('Sua sessão terminou. Entre de novo.', 'Your session ended. Sign in again.'),
    validation_failed: t('Revise os campos destacados.', 'Review the highlighted fields.'),
    not_found: t('Item não encontrado.', 'Item not found.'),
    wrong_password: t('Senha incorreta.', 'Wrong password.'),
  };
  return messages[code] ?? t('Não foi possível concluir. Tente de novo.', 'It did not work. Try again.');
}

function LaunchSwitchCard({ onError, writer }: {
  onError: (message: string | null) => void;
  writer: boolean;
}) {
  const { session } = useOfficeSession();
  const { t } = useLanguage();
  const { confirmWrite, writeDialog } = useConfirmWrite();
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
      onError(trainingFailure(failure, t));
    }
  }, [session, onError, t]);
  useEffect(() => { void load(); }, [load]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!session || launched === null) {
      return;
    }
    const action = launched ? t('Retirar do ar?', 'Take offline?') : t('Colocar no ar?', 'Go live?');
    if (!await confirmWrite(action, t('Treinos e alimentos', 'Training and foods'))) return;
    try {
      setLaunched((await api.adminChangeTrainingLaunch(session.token, {
        password,
        launched: !launched,
      })).launched);
      setPassword('');
      onError(null);
    } catch (failure) {
      onError(trainingFailure(failure, t));
    }
  };

  return (
    <Panel title={t('Lançamento público', 'Public launch')} testId="launch-panel">
      {writeDialog}
      <div className="px-5 pb-5">
        <p className="mb-3 text-sm" data-testid="launch-scope">
          {launchScope(t)}
        </p>
        <p className="mb-3 text-sm">
          {t('Estado', 'State')}
          {': '}
          <Badge variant={launched ? 'success' : 'secondary'} data-testid="launch-state">
            {launchLabel(launched, t)}
          </Badge>
        </p>
        {launched !== null && (
          <p className="mb-3 text-sm" data-testid="launch-effects">
            {launchEffects(launched, t)}
          </p>
        )}
        {writer ? (
          <p className="mb-3 text-sm" data-testid="launch-confirm-hint">
            {launchConfirmHint(launched, t)}
          </p>
        ) : null}
        {writer ? (
        <form onSubmit={submit} className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
          <Field label={t('Confirme com sua senha de operador', 'Confirm with your operator password')} >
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
            <Rocket /> {launched ? t('Tirar do ar', 'Take down') : t('Colocar no ar', 'Go live')}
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
  const { t } = useLanguage();
  const { confirmWrite, writeDialog } = useConfirmWrite();
  const [title, setTitle] = useState(program.title);
  const run = async (label: string, action: () => Promise<unknown>, destructive = false) => {
    if (!await confirmWrite(label, program.title, destructive)) return;
    try {
      await action();
      onError(null);
      onChanged();
    } catch (failure) {
      onError(trainingFailure(failure, t));
    }
  };
  const toggleField = (field: string, checked: boolean) => {
    const next = checked
      ? [...new Set([...program.confirmedFields, field])]
      : program.confirmedFields.filter((name) => name !== field);
    const label = field === 'title' ? t('título', 'title') : t('estrutura', 'structure');
    const action = checked
      ? t(`Confirmar ${label}?`, `Confirm ${label}?`)
      : t(`Remover confirmação de ${label}?`, `Unconfirm ${label}?`);
    void run(action, () => api.adminConfirmTrainingProgram(session!.token, program.id, next));
  };

  return (
    <TR data-testid={`admin-program-${program.id}`}>
      {writeDialog}
      <TD>
        <Input
          aria-label={t('Título do programa', 'Program title')}
          readOnly={!writer}
          data-testid={`program-title-${program.id}`}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
        />
        <p className="mt-1 font-mono text-xs text-subtle">
          {program.sourceKey} · {program.externalId}
        </p>
      </TD>
      <TD className="text-muted">{t(`${program.days.length} dias`, `${program.days.length} days`)}</TD>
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
              {field === 'title' ? t('título confirmado', 'title confirmed') : t('estrutura confirmada', 'structure confirmed')}
            </label>
          ))}
        </div>
      </TD>
      <TD>
        {program.retiredAt
          ? <Badge variant="secondary">{t('aposentado', 'retired')}</Badge>
          : <Badge variant="success">{t('ativo', 'active')}</Badge>}
        {program.operatorEditedAt ? <Badge variant="info">{t('editado', 'edited')}</Badge> : null}
      </TD>
      {writer ? (
      <TD>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="outline"
            data-testid={`save-program-${program.id}`}
            disabled={title === program.title || !title.trim() || program.retiredAt !== null}
            aria-label={t(`Salvar ${program.title}`, `Save ${program.title}`)}
            onClick={() => void run(
              t('Salvar programa?', 'Save program?'),
              () => api.adminEditTrainingProgram(session!.token, program.id, { title }),
            )}
          >
            <Check /> {t('Salvar', 'Save')}
          </Button>
          {program.retiredAt === null ? (
            <Button
              size="sm"
              variant="ghost"
              data-testid={`retire-program-${program.id}`}
              aria-label={t(`Aposentar ${program.title}`, `Retire ${program.title}`)}
              onClick={() => void run(
                t('Aposentar programa?', 'Retire program?'),
                () => api.adminRetireTrainingProgram(session!.token, program.id),
                true,
              )}
            >
              <Archive /> {t('Aposentar', 'Retire')}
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
  const { t } = useLanguage();
  const { confirmWrite, writeDialog } = useConfirmWrite();
  const [muscle, setMuscle] = useState(exercise.primaryMuscle ?? '');
  const [equipment, setEquipment] = useState(exercise.equipment ?? '');
  const run = async (label: string, action: () => Promise<unknown>, destructive = false) => {
    if (!await confirmWrite(label, exercise.name, destructive)) return;
    try {
      await action();
      onError(null);
      onChanged();
    } catch (failure) {
      onError(trainingFailure(failure, t));
    }
  };

  return (
    <TR data-testid={`admin-exercise-${exercise.id}`}>
      {writeDialog}
      <TD>
        <p className="font-medium">{exercise.name}</p>
        <p className="font-mono text-xs text-subtle">{exercise.normalizedName}</p>
      </TD>
      <TD>
        <Input
          aria-label={t('Músculo principal', 'Primary muscle')}
          readOnly={!writer}
          data-testid={`muscle-${exercise.id}`}
          value={muscle}
          onChange={(event) => setMuscle(event.target.value)}
        />
        <div className="mt-1 flex gap-1">
          {exercise.muscleConfirmed ? <Badge variant="success">{t('confirmado', 'confirmed')}</Badge> : null}
          {exercise.conflictingMuscle ? (
            <Badge variant="warning">{t('conflito', 'conflict')}: {exercise.conflictingMuscle}</Badge>
          ) : null}
        </div>
      </TD>
      <TD>
        <Input
          aria-label={t('Equipamento', 'Equipment')}
          readOnly={!writer}
          data-testid={`equipment-${exercise.id}`}
          value={equipment}
          onChange={(event) => setEquipment(event.target.value)}
        />
      </TD>
      <TD>
        {exercise.retiredAt
          ? <Badge variant="secondary">{t('aposentado', 'retired')}</Badge>
          : <Badge variant="success">{t('ativo', 'active')}</Badge>}
      </TD>
      {writer ? (
      <TD>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="outline"
            data-testid={`save-exercise-${exercise.id}`}
            disabled={exercise.retiredAt !== null}
            aria-label={t(`Salvar ${exercise.name}`, `Save ${exercise.name}`)}
            onClick={() => void run(t('Salvar exercício?', 'Save exercise?'), () => api.adminEditTrainingExercise(
              session!.token,
              exercise.id,
              {
                primaryMuscle: muscle.trim() || null,
                equipment: equipment.trim() || null,
              },
            ))}
          >
            <Check /> {t('Salvar', 'Save')}
          </Button>
          {exercise.retiredAt === null ? (
            <Button
              size="sm"
              variant="ghost"
              data-testid={`retire-exercise-${exercise.id}`}
              aria-label={t(`Aposentar ${exercise.name}`, `Retire ${exercise.name}`)}
              onClick={() => void run(
                t('Aposentar exercício?', 'Retire exercise?'),
                () => api.adminRetireTrainingExercise(session!.token, exercise.id),
                true,
              )}
            >
              <Archive /> {t('Aposentar', 'Retire')}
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
  const { t } = useLanguage();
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
      setError(trainingFailure(failure, t));
    }
  }, [session, t]);
  useEffect(() => { void load(); }, [load]);

  const writer = canWriteCatalog(session?.roles ?? []);
  return (
    <div className="space-y-6">
      <PageHeader
        title={t('Treinos', 'Training')}
        description={t('Programas e exercícios importados, confirmação de campos e publicação.', 'Imported programs and exercises, field confirmation, and publishing.')}
      />
      {error ? (
        <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">
          {error}
        </p>
      ) : null}
      {writer ? null : (
        <p className="rounded-lg border border-border bg-surface p-3 text-sm text-muted" data-testid="training-read-only">
          {t('Seu papel lê os treinos, mas não os altera.', 'Your role reads the training data but does not change it.')}
        </p>
      )}
      <LaunchSwitchCard onError={setError} writer={writer} />
      <Panel title={t('Programas importados', 'Imported programs')}>
        <Table>
          <THead>
            <TR>
              <TH>{t('Programa', 'Program')}</TH>
              <TH>{t('Estrutura', 'Structure')}</TH>
              <TH>{t('Confirmações', 'Confirmations')}</TH>
              <TH>{t('Estado', 'State')}</TH>
              {writer ? <TH>{t('Ações', 'Actions')}</TH> : null}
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
          <p className="px-5 pb-5 text-sm text-subtle">{t('Nenhum programa importado ainda.', 'No program imported yet.')}</p>
        ) : null}
      </Panel>
      <Panel title={t('Biblioteca de exercícios', 'Exercise library')}>
        <Table>
          <THead>
            <TR>
              <TH>{t('Exercício', 'Exercise')}</TH>
              <TH>{t('Músculo principal', 'Primary muscle')}</TH>
              <TH>{t('Equipamento', 'Equipment')}</TH>
              <TH>{t('Estado', 'State')}</TH>
              {writer ? <TH>{t('Ações', 'Actions')}</TH> : null}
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
          <p className="px-5 pb-5 text-sm text-subtle">{t('Nenhum exercício importado ainda.', 'No exercise imported yet.')}</p>
        ) : null}
      </Panel>
    </div>
  );
}
