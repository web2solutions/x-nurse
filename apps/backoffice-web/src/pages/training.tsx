import {
  type FormEvent, useCallback, useEffect, useState,
} from 'react';
import { Link, useSearchParams } from 'react-router';
import { Archive, Check, Rocket } from 'lucide-react';
import {
  Badge, Button, CrudGrid, Field, Input, PageHeader, Panel, Tabs, type Column,
} from '@x-nurse/ui';
import {
  ApiFailure, type AdminExercise, type AdminProgram,
} from '@x-nurse/contracts';
import { api } from '../api';
import { useConfirmWrite } from '../confirm-write';
import { useLanguage } from '../language';
import { useOfficeTrailLabel } from '../office-trail';
import { useOfficeSession } from '../session';
import { canWriteCatalog } from './catalog';
import { DeskCounts } from './desk-grid';
import { DeskSkeleton, LoadBar } from '../load-state';
import { equipmentLabel, muscleLabel } from './training-labels';

type Translate = (pt: string, en: string) => string;

const confirmable = ['title', 'days'] as const;

function confirmedLabel(field: string, t: Translate): string {
  if (field === 'title') return t('título', 'title');
  if (field === 'days') return t('estrutura', 'structure');
  return field;
}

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
    confirmation_failed: t(
      'Não foi possível confirmar a alteração do lançamento. Verifique sua senha e tente novamente.',
      'The launch change could not be confirmed. Check your password and try again.',
    ),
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

function ProgramDetail({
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
  const [tab, setTab] = useState<'view' | 'edit'>('view');
  const [title, setTitle] = useState(program.title);
  useEffect(() => { setTitle(program.title); }, [program.title]);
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
    <div className="space-y-3">
      {writeDialog}
      <Tabs
        label={t('Linha do programa', 'Program row')}
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'view', label: t('Dados', 'Data') },
          { id: 'edit', label: t('Edição', 'Edit') },
        ]}
      />
      {tab === 'view' ? (
        <div className="space-y-3">
          <p className="font-mono text-xs text-subtle">{program.sourceKey} · {program.externalId}</p>
          {program.days.map((day) => (
            <div key={day.id}>
              <p className="font-medium">{day.label}</p>
              <ul className="mt-1 space-y-1 text-sm">
                {day.lines.map((line) => (
                  <li key={line.id}>
                    {line.exerciseName}
                    {' · '}
                    {t(`${line.setCount} séries`, `${line.setCount} sets`)}
                    {' · '}
                    {line.repLow === line.repHigh
                      ? t(`${line.repLow} repetições`, `${line.repLow} reps`)
                      : t(`${line.repLow}–${line.repHigh} repetições`, `${line.repLow}–${line.repHigh} reps`)}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-3">
          <Field label={t('Título do programa', 'Program title')}>
            {(id) => (
              <Input
                id={id}
                aria-label={t('Título do programa', 'Program title')}
                readOnly={!writer}
                data-testid={`program-title-${program.id}`}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
              />
            )}
          </Field>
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
          {writer ? (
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
          ) : null}
        </div>
      )}
    </div>
  );
}

function ExerciseDetail({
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
  const [tab, setTab] = useState<'view' | 'edit'>('view');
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
    <div className="space-y-3">
      {writeDialog}
      <Tabs
        label={t('Linha do exercício', 'Exercise row')}
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'view', label: t('Dados', 'Data') },
          { id: 'edit', label: t('Edição', 'Edit') },
        ]}
      />
      {tab === 'view' ? (
        <dl className="grid gap-3 sm:grid-cols-2">
          <div><dt className="text-xs text-muted">{t('Exercício', 'Exercise')}</dt><dd>{exercise.name}</dd></div>
          <div><dt className="text-xs text-muted">{t('Nome normalizado', 'Normalized name')}</dt><dd className="font-mono text-xs">{exercise.normalizedName}</dd></div>
          <div><dt className="text-xs text-muted">{t('Músculo principal', 'Primary muscle')}</dt><dd>{muscleLabel(exercise.primaryMuscle, t)}</dd></div>
          <div><dt className="text-xs text-muted">{t('Chave do músculo', 'Muscle key')}</dt><dd className="font-mono text-xs">{exercise.primaryMuscle || t('Sem músculo gravado', 'No stored muscle')}</dd></div>
          <div><dt className="text-xs text-muted">{t('Equipamento', 'Equipment')}</dt><dd>{equipmentLabel(exercise.equipment, t)}</dd></div>
          <div><dt className="text-xs text-muted">{t('Chave do equipamento', 'Equipment key')}</dt><dd className="font-mono text-xs">{exercise.equipment || t('Sem equipamento gravado', 'No stored equipment')}</dd></div>
          <div>
            <dt className="text-xs text-muted">{t('Confirmação', 'Confirmation')}</dt>
            <dd>{exercise.muscleConfirmed ? t('Confirmado', 'Confirmed') : t('Não confirmado', 'Not confirmed')}</dd>
          </div>
        </dl>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('Músculo principal', 'Primary muscle')} hint={t('A chave gravada. A lista mostra o nome em português.', 'The stored key. The list shows the Portuguese name.')}>
            {(id) => (
              <Input
                id={id}
                aria-label={t('Músculo principal', 'Primary muscle')}
                readOnly={!writer}
                data-testid={`muscle-${exercise.id}`}
                value={muscle}
                onChange={(event) => setMuscle(event.target.value)}
              />
            )}
          </Field>
          <Field label={t('Equipamento', 'Equipment')} hint={t('A chave gravada. A lista mostra o nome em português.', 'The stored key. The list shows the Portuguese name.')}>
            {(id) => (
              <Input
                id={id}
                aria-label={t('Equipamento', 'Equipment')}
                readOnly={!writer}
                data-testid={`equipment-${exercise.id}`}
                value={equipment}
                onChange={(event) => setEquipment(event.target.value)}
              />
            )}
          </Field>
          {writer ? (
            <div className="flex gap-2 sm:col-span-2">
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
          ) : null}
        </div>
      )}
    </div>
  );
}

function TrainingNotice({ error, writer }: { error: string | null; writer: boolean }) {
  const { t } = useLanguage();
  return (
    <>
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
    </>
  );
}

/** Exercise library the member plan copies (007, 009/FR-019). */
export function TrainingExercisesPage() {
  const { session } = useOfficeSession();
  const { t } = useLanguage();
  const [exercises, setExercises] = useState<AdminExercise[] | null>(null);
  const [reading, setReading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!session) {
      return;
    }
    setReading(true);
    try {
      setExercises(await api.adminTrainingExercises(session.token));
      setError(null);
    } catch (failure) {
      setError(trainingFailure(failure, t));
    } finally {
      setReading(false);
    }
  }, [session, t]);
  useEffect(() => { void load(); }, [load]);
  useOfficeTrailLabel([t('Medicina esportiva', 'Sports medicine'), t('Exercícios', 'Exercises')]);

  const writer = canWriteCatalog(session?.roles ?? []);
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get('q') ?? '');
  const muscleGap = params.get('lacuna') === 'musculo';
  const muscle = params.get('musculo');
  const equipment = params.get('equipamento');
  const query = search.trim().toLocaleLowerCase('pt-BR');
  const uso = params.get('uso');
  const [sessionNames, setSessionNames] = useState<Set<string> | null>(null);
  useEffect(() => {
    if (!session || uso !== 'fora') return;
    void api.adminBiSports(session.token).then((bi) => {
      setSessionNames(new Set(bi.exercises.map((row) => row.name)));
    }).catch((failure: unknown) => setError(trainingFailure(failure, t)));
  }, [session, uso, t]);
  const shown = (exercises ?? []).filter((exercise) => (
    (!muscleGap || !exercise.muscleConfirmed)
    && (!muscle || exercise.primaryMuscle === muscle)
    && (!equipment || exercise.equipment === equipment)
    && (!query || exercise.name.toLocaleLowerCase('pt-BR').includes(query))
    && (uso !== 'fora' || (sessionNames !== null && !sessionNames.has(exercise.name)))
  ));
  const columns: Column<AdminExercise>[] = [
    {
      key: 'name',
      header: t('Exercício', 'Exercise'),
      sortValue: (exercise) => exercise.name,
      cell: (exercise) => (
        <span className="font-medium">{exercise.name}</span>
      ),
    },
    {
      key: 'muscle',
      header: t('Músculo principal', 'Primary muscle'),
      sortValue: (exercise) => exercise.primaryMuscle,
      cell: (exercise) => (
        <span>
          <span className="block">{muscleLabel(exercise.primaryMuscle, t)}</span>
          {exercise.conflictingMuscle ? (
            <Badge variant="warning">{t('Conflito', 'Conflict')}</Badge>
          ) : null}
          {!exercise.muscleConfirmed && !exercise.conflictingMuscle ? (
            <Badge variant="warning">{t('Sem confirmação', 'Unconfirmed')}</Badge>
          ) : null}
        </span>
      ),
    },
    {
      key: 'equipment',
      header: t('Equipamento', 'Equipment'),
      sortValue: (exercise) => exercise.equipment,
      cell: (exercise) => equipmentLabel(exercise.equipment, t),
    },
    ...(shown.some((exercise) => exercise.retiredAt) ? [{
      key: 'state',
      header: t('Estado', 'State'),
      sortValue: (exercise: AdminExercise) => exercise.retiredAt,
      cell: (exercise: AdminExercise) => (exercise.retiredAt
        ? <Badge variant="secondary">{t('aposentado', 'retired')}</Badge>
        : null),
    }] : []),
  ];
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t('Medicina esportiva', 'Sports medicine')}
        title={t('Exercícios', 'Exercises')}
        description={t(
          'Papel: o plano do membro copia este exercício. Músculo, equipamento e confirmação decidem o que a página pública mostra. O operador não edita a sessão do membro.',
          'Role: the member plan copies this exercise. Muscle, equipment, and confirmation decide what the public page shows. The operator does not edit the member session.',
        )}
      />
      <TrainingNotice error={error} writer={writer} />
      <Tabs
        label={t('Seções de exercícios', 'Exercise sections')}
        value={params.get('aba') === 'lancamento' ? 'lancamento' : 'biblioteca'}
        onChange={(next) => {
          const copy = new URLSearchParams(params);
          if (next === 'biblioteca') copy.delete('aba');
          else copy.set('aba', next);
          setParams(copy, { replace: true });
        }}
        tabs={[
          { id: 'biblioteca', label: t('Biblioteca', 'Library') },
          { id: 'lancamento', label: t('Lançamento', 'Launch') },
        ]}
      />
      {params.get('aba') === 'lancamento' ? <LaunchSwitchCard onError={setError} writer={writer} /> : null}
      {params.get('aba') === 'lancamento' ? null : (
      <>
      {exercises ? (
        <DeskCounts items={[
          { href: '/medicina-esportiva/exercicios', label: t(`${exercises.length} exercícios`, `${exercises.length} exercises`) },
          {
            href: '/medicina-esportiva/exercicios?lacuna=musculo',
            label: t(
              `${exercises.filter((exercise) => !exercise.muscleConfirmed).length} sem músculo confirmado`,
              `${exercises.filter((exercise) => !exercise.muscleConfirmed).length} without a confirmed muscle`,
            ),
          },
        ]} />
      ) : null}
      {muscleGap || muscle || equipment || params.get('q') || uso ? (
        <p className="text-sm">
          {muscleGap || muscle || equipment || uso
            ? t('Lista filtrada pelo painel do domínio.', 'List filtered by the domain dashboard.')
            : t('Lista filtrada.', 'Filtered list.')}
          {' '}
          <Link to="/medicina-esportiva/exercicios" className="text-primary-text hover:underline">
            {t('Limpar filtro', 'Clear filter')}
          </Link>
        </p>
      ) : null}
      <Field label={t('Buscar exercício', 'Search exercise')}>
        {(id) => <Input id={id} type="search" value={search} onChange={(event) => setSearch(event.target.value)} />}
      </Field>
      {!exercises && reading ? <DeskSkeleton label={t('Carregando exercícios', 'Loading exercises')} /> : null}
      {exercises && reading ? <LoadBar label={t('Carregando exercícios', 'Loading exercises')} /> : null}
      {exercises ? <CrudGrid
        caption={t('Biblioteca de exercícios', 'Exercise library')}
        columns={columns}
        rows={shown}
        rowKey={(exercise) => exercise.id}
        rowTestId={(exercise) => `admin-exercise-${exercise.id}`}
        expandedKey={expanded}
        onExpandedChange={setExpanded}
        pageSize={200}
        testId="exercise-table"
        detail={(exercise) => (
          <ExerciseDetail
            key={`${exercise.id}-${exercise.retiredAt ?? 'ativo'}`}
            exercise={exercise}
            onChanged={() => { void load(); }}
            onError={setError}
            writer={writer}
          />
        )}
        empty={{
          title: exercises?.length === 0
            ? t('Nenhum exercício importado ainda.', 'No exercise imported yet.')
            : t('Nenhum exercício com esse nome.', 'No exercise with that name.'),
        }}
      /> : null}
      </>
      )}
    </div>
  );
}

/** Imported programs the member plan copies (007, 009/FR-019). */
export function TrainingProgramsPage() {
  const { session } = useOfficeSession();
  const { t } = useLanguage();
  const [programs, setPrograms] = useState<AdminProgram[] | null>(null);
  const [reading, setReading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [params] = useSearchParams();
  const [search, setSearch] = useState(params.get('q') ?? '');

  const load = useCallback(async () => {
    if (!session) {
      return;
    }
    setReading(true);
    try {
      setPrograms(await api.adminTrainingPrograms(session.token));
      setError(null);
    } catch (failure) {
      setError(trainingFailure(failure, t));
    } finally {
      setReading(false);
    }
  }, [session, t]);
  useEffect(() => { void load(); }, [load]);
  useOfficeTrailLabel([t('Medicina esportiva', 'Sports medicine'), t('Programas', 'Programs')]);

  const writer = canWriteCatalog(session?.roles ?? []);
  const unconfirmed = params.get('lacuna') === 'confirmacao';
  const query = search.trim().toLocaleLowerCase('pt-BR');
  const shown = (programs ?? []).filter((program) => (
    (!unconfirmed || program.confirmedFields.length === 0)
    && (query === '' || program.title.toLocaleLowerCase('pt-BR').includes(query))
  ));
  const columns: Column<AdminProgram>[] = [
    {
      key: 'title',
      header: t('Programa', 'Program'),
      sortValue: (program) => program.title,
      cell: (program) => (
        <span className="font-medium">{program.title}</span>
      ),
    },
    {
      key: 'days',
      header: t('Estrutura', 'Structure'),
      sortValue: (program) => program.days.length,
      cell: (program) => t(`${program.days.length} dias`, `${program.days.length} days`),
    },
    {
      key: 'confirmed',
      header: t('Confirmações', 'Confirmations'),
      sortValue: (program) => program.confirmedFields.length,
      cell: (program) => (program.confirmedFields.length === 0
        ? t('Sem campo confirmado', 'No confirmed field')
        : program.confirmedFields.map((field) => confirmedLabel(field, t)).join(', ')),
    },
    ...(shown.some((program) => program.retiredAt || program.operatorEditedAt) ? [{
      key: 'state',
      header: t('Estado', 'State'),
      sortValue: (program: AdminProgram) => program.retiredAt,
      cell: (program: AdminProgram) => (
        <span className="flex flex-wrap gap-1">
          {program.retiredAt
            ? <Badge variant="secondary">{t('aposentado', 'retired')}</Badge>
            : null}
          {program.operatorEditedAt ? <Badge variant="info">{t('editado', 'edited')}</Badge> : null}
        </span>
      ),
    }] : []),
  ];
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t('Medicina esportiva', 'Sports medicine')}
        title={t('Programas', 'Programs')}
        description={t(
          'Papel: o plano do membro copia este programa, com dias e confirmação. O operador não edita a sessão do membro.',
          'Role: the member plan copies this program, with days and confirmation. The operator does not edit the member session.',
        )}
      />
      <TrainingNotice error={error} writer={writer} />
      <LaunchSwitchCard onError={setError} writer={writer} />
      {unconfirmed || params.get('q') ? (
        <p className="text-sm">
          {unconfirmed
            ? t('Lista filtrada pelo painel do domínio.', 'List filtered by the domain dashboard.')
            : t('Lista filtrada.', 'Filtered list.')}
          {' '}
          <Link to="/medicina-esportiva/programas" className="text-primary-text hover:underline">
            {t('Limpar filtro', 'Clear filter')}
          </Link>
        </p>
      ) : null}
      <Field label={t('Buscar programa', 'Search program')}>
        {(id) => <Input id={id} type="search" value={search} onChange={(event) => setSearch(event.target.value)} />}
      </Field>
      {!programs && reading ? <DeskSkeleton label={t('Carregando programas', 'Loading programs')} /> : null}
      {programs && reading ? <LoadBar label={t('Carregando programas', 'Loading programs')} /> : null}
      {programs ? <CrudGrid
        caption={t('Programas importados', 'Imported programs')}
        columns={columns}
        rows={shown}
        rowKey={(program) => program.id}
        rowTestId={(program) => `admin-program-${program.id}`}
        expandedKey={expanded}
        onExpandedChange={setExpanded}
        pageSize={50}
        testId="program-table"
        detail={(program) => (
          <ProgramDetail
            key={program.id}
            program={program}
            onChanged={() => { void load(); }}
            onError={setError}
            writer={writer}
          />
        )}
        empty={{
          title: programs?.length === 0
            ? t('Nenhum programa importado ainda.', 'No program imported yet.')
            : t('Nenhum programa com esse nome.', 'No program with that name.'),
        }}
      /> : null}
    </div>
  );
}
