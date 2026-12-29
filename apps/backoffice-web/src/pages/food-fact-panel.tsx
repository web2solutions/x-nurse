import {
  type FormEvent, useCallback, useEffect, useState,
} from 'react';
import {
  Badge, Button, Field, Input,
} from '@x-nurse/ui';
import {
  ApiFailure, type FoodView, type ProvenanceView,
} from '@x-nurse/contracts';
import { api } from '../api';
import { useConfirmWrite } from '../confirm-write';
import foodLabel from '../food-labels';
import { useLanguage } from '../language';
import { useOfficeSession } from '../session';
import { LoadBar, PanelSkeleton } from '../load-state';
import {
  foodDatumLabel, foodDatumState, foodDatumTone, measure, missingFact,
} from './desk-labels';

type Translate = (pt: string, en: string) => string;
type GlycemicSource = NonNullable<ProvenanceView['glycemicOptions']>[number];

const estimateNutrients = new Set([
  'calories', 'protein', 'carbohydrate', 'fat', 'fiber', 'collagen',
  'vitaminA', 'vitaminC', 'vitaminE', 'vitaminK', 'vitaminD',
  'vitaminB1', 'vitaminB2', 'vitaminB3', 'vitaminB5', 'vitaminB6', 'vitaminB9', 'vitaminB12',
  'iron', 'zinc', 'manganese', 'magnesium', 'calcium', 'phosphorus',
  'potassium', 'sodium', 'selenium', 'copper',
  'leucine', 'isoleucine', 'valine', 'threonine', 'lysine', 'methionine',
  'phenylalanine', 'tryptophan', 'histidine', 'tyrosine', 'glycine', 'arginine', 'citrulline',
]);

const deskFacts = [
  'servingSizeGrams', 'calories', 'protein', 'carbohydrate', 'fat', 'fiber', 'glycemicIndex',
] as const;

function refusalMessage(reason: string | undefined, t: Translate): string {
  const messages: Record<string, [string, string]> = {
    'not-a-gap': ['Este nutriente já tem valor. Estimativas servem apenas para dados ausentes.', 'This nutrient already has a value. Estimates only fill missing data.'],
    negative: ['A estimativa não pode ser negativa.', 'The estimate cannot be negative.'],
    'outside-bounds': ['A estimativa está fora dos limites enviados.', 'The estimate is outside the sent bounds.'],
    'calorie-mismatch': ['A estimativa não passa na checagem de calorias.', 'The estimate fails the calorie check.'],
  };
  const [pt, en] = messages[reason ?? ''] ?? ['', ''];
  return pt === '' ? t('Não foi possível concluir. Tente de novo.', 'It did not work. Try again.') : t(pt, en);
}

function nutritionFailure(failure: unknown, t: Translate): string {
  const code = failure instanceof ApiFailure ? failure.code : 'unexpected';
  if (code === 'refused') {
    return refusalMessage(failure instanceof ApiFailure ? failure.fields[0] : undefined, t);
  }
  const messages: Record<string, string> = {
    role_denied: t('Seu papel não permite esta ação.', 'Your role does not allow this action.'),
    session_ended: t('Sua sessão terminou. Entre de novo.', 'Your session ended. Sign in again.'),
    validation_failed: t('Revise os campos destacados.', 'Review the highlighted fields.'),
    not_found: t('Alimento não encontrado.', 'Food not found.'),
  };
  return messages[code] ?? t('Não foi possível concluir. Tente de novo.', 'It did not work. Try again.');
}

function foodWorking(food: FoodView, field: string): number | null | undefined {
  if (field === 'glycemicIndex') return food.glycemicIndex;
  if (field === 'servingSizeGrams') return food.servingSizeGrams;
  return food.working[field];
}

function foodSnapshot(food: FoodView, field: string): number | null | undefined {
  if (field === 'servingSizeGrams') return food.snapshotServingSizeGrams;
  if (field === 'glycemicIndex') return null;
  return food.snapshot[field];
}

function factText(food: FoodView, field: string, t: Translate): string {
  const working = foodWorking(food, field);
  if (working === null || working === undefined) return missingFact(field, t);
  if (field === 'calories') return measure(working, 'kcal');
  if (field === 'servingSizeGrams') {
    return `${working} ${food.servingUnit ?? ''}`.trim();
  }
  if (field === 'glycemicIndex') return String(working);
  return measure(working, 'g');
}

function GlycemicSources({ options, onConfirm, busy }: {
  options: GlycemicSource[];
  onConfirm: (choice: GlycemicSource) => Promise<void>;
  busy: boolean;
}) {
  const { t } = useLanguage();
  const selected = options.some((option) => option.confirmed);
  const available = options.filter((option) => option.selectable);
  const conflict = new Set(available.map((option) => option.value)).size > 1;
  const classes = {
    table: t('Tabela publicada', 'Published table'),
    study: t('Estudo revisado por pares', 'Peer-reviewed study'),
    community: t('Comunidade', 'Community'),
  };
  const date = new Intl.DateTimeFormat(t('pt-BR', 'en-US'), {
    dateStyle: 'medium', timeStyle: 'long', timeZone: 'UTC',
  });
  return (
    <section className="space-y-2" data-testid="glycemic-options" aria-busy={busy}>
      {!selected && available.length > 1 ? (
        <p>{conflict
          ? t('As fontes divergem. Escolha a fonte que confirma o valor.', 'Sources disagree. Choose the source that supports the value.')
          : t('As fontes concordam. Escolha qual delas confirma o valor.', 'Sources agree. Choose which source supports the value.')}</p>
      ) : null}
      <ul className="divide-y divide-border rounded-lg border border-border bg-card" aria-live="polite">
        {options.map((option) => (
          <li
            key={option.sourceKey}
            data-testid={`glycemic-source-${option.sourceKey}`}
            className="flex flex-wrap items-center gap-3 p-3 whitespace-normal"
          >
            <strong className="text-xl tabular-nums">{option.value}</strong>
            <div className="min-w-0 flex-1 basis-60 space-y-1 text-sm [overflow-wrap:anywhere]">
              <p className="font-medium">{classes[option.rank]}</p>
              {option.source ? <p>{option.source}</p> : null}
              <p className="text-muted">
                {option.importedAt ? (
                  <time dateTime={option.importedAt}>
                    {t('Importação', 'Imported')} · {date.format(new Date(option.importedAt))}
                  </time>
                ) : t('Data de importação desconhecida', 'Import date unknown')}
              </p>
              <p className="text-muted">
                {t('ID da fonte', 'Source ID')} <code className="text-xs">{option.sourceKey}</code>
              </p>
            </div>
            {option.confirmed ? (
              <Badge variant="success">{t('confirmado', 'confirmed')}</Badge>
            ) : null}
            {!option.confirmed && (selected || !option.selectable) ? (
              <Badge variant="secondary">{t('não escolhida', 'not chosen')}</Badge>
            ) : null}
            {!selected && option.selectable ? (
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                aria-label={`${t('Confirmar', 'Confirm')} ${option.value} · ${option.source ?? classes[option.rank]} · ${option.sourceKey}`}
                onClick={() => void onConfirm(option)}
              >
                {t(`Confirmar ${option.value}`, `Confirm ${option.value}`)}
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** One food fact, outside the scrolling table (009/FR-028). */
export function FoodFactPanel({
  food, fact, reload = 0, onFact, onChanged, onError,
}: {
  food: FoodView;
  fact: string;
  reload?: number;
  onFact: (field: string) => void;
  onChanged: () => void;
  onError: (message: string | null) => void;
}) {
  const { session } = useOfficeSession();
  const { t } = useLanguage();
  const { confirmWrite, writeDialog } = useConfirmWrite();
  const [provenance, setProvenance] = useState<ProvenanceView | null>(null);
  const [reading, setReading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [confirmingIndex, setConfirmingIndex] = useState(false);
  const [value, setValue] = useState('');
  const [minimum, setMinimum] = useState('');
  const [maximum, setMaximum] = useState('');
  const [estimateError, setEstimateError] = useState<string | null>(null);
  const [calorieValue, setCalorieValue] = useState('');
  const namePt = food.namePt || food.nameEn || food.id;
  const nameEn = food.nameEn || food.namePt || food.id;
  const label = fact === 'servingSizeGrams'
    ? t('Porção', 'Serving')
    : foodLabel(fact, t);

  const load = useCallback(async () => {
    if (!session) return;
    setReading(true);
    try {
      setProvenance(await api.adminFoodProvenance(session.token, food.id));
      setFailed(false);
      onError(null);
    } catch (failure) {
      setFailed(true);
      onError(nutritionFailure(failure, t));
    } finally {
      setReading(false);
    }
  }, [session, food.id, onError, t]);
  useEffect(() => { void load(); }, [load, reload]);

  const confirm = async (chosen: 'working' | 'snapshot') => {
    if (!await confirmWrite(t('Confirmar valor?', 'Confirm value?'), `${t(namePt, nameEn)} · ${label}`)) return;
    try {
      await api.adminConfirmFoodField(session!.token, food.id, { field: fact, chosen });
      onError(null);
      await load();
      onChanged();
    } catch (failure) {
      onError(nutritionFailure(failure, t));
    }
  };

  const confirmGlycemic = async (choice: GlycemicSource) => {
    if (!await confirmWrite(t('Confirmar índice glicêmico?', 'Confirm glycemic index?'), `${t(namePt, nameEn)} · ${choice.value}`)) return;
    setConfirmingIndex(true);
    try {
      await api.adminConfirmFoodField(session!.token, food.id, {
        field: 'glycemicIndex',
        chosen: 'working',
        glycemic: { value: choice.value, rank: choice.rank, sourceKey: choice.sourceKey },
      });
      onError(null);
      await load();
      onChanged();
    } catch (failure) {
      onError(nutritionFailure(failure, t));
    } finally {
      setConfirmingIndex(false);
    }
  };

  const acceptCalories = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!await confirmWrite(t('Aceitar correção?', 'Accept correction?'), `${t(namePt, nameEn)} · ${calorieValue} kcal`)) return;
    try {
      await api.adminAcceptCalories(session!.token, food.id, Number(calorieValue));
      setCalorieValue('');
      onError(null);
      await load();
      onChanged();
    } catch (failure) {
      onError(nutritionFailure(failure, t));
    }
  };

  const submitEstimate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!await confirmWrite(t('Enviar estimativa?', 'Submit estimate?'), `${t(namePt, nameEn)} · ${label}`)) return;
    setEstimateError(null);
    try {
      await api.adminSubmitFoodEstimate(session!.token, food.id, {
        nutrient: fact,
        value: Number(value),
        minimum: Number(minimum),
        maximum: Number(maximum),
      });
      setValue('');
      setMinimum('');
      setMaximum('');
      onError(null);
      await load();
      onChanged();
    } catch (failure) {
      setEstimateError(nutritionFailure(failure, t));
    }
  };

  if (!provenance && failed) {
    return (
      <p role="alert" className="text-sm text-danger">
        {t('Não foi possível ler a proveniência. Tente de novo.', 'Could not read the provenance. Try again.')}
      </p>
    );
  }
  if (!provenance) {
    return <PanelSkeleton label={t('Carregando proveniência', 'Loading provenance')} />;
  }

  const entry = provenance.fields.find((item) => item.field === fact);
  const working = fact === 'glycemicIndex'
    ? food.glycemicIndex
    : (entry?.working ?? foodWorking(food, fact) ?? null);
  const snapshot = entry?.snapshot ?? foodSnapshot(food, fact) ?? null;
  const state = foodDatumState(fact, working, snapshot, food.confirmedFields);
  const glycemic = fact === 'glycemicIndex' ? (provenance.glycemicOptions ?? []) : [];
  const gap = working === null || working === undefined;
  const caloriesField = provenance.fields.find((item) => item.field === 'calories');
  const canCorrect = fact === 'calories'
    && provenance.flags.includes('calorie-mismatch')
    && caloriesField !== undefined
    && !caloriesField.confirmed;
  const canEstimate = gap && estimateNutrients.has(fact);
  const facts = [
    ...deskFacts,
    ...[...estimateNutrients].filter((field) => (
      !deskFacts.includes(field as (typeof deskFacts)[number])
    )),
    ...provenance.fields.map((item) => item.field).filter((field) => (
      !deskFacts.includes(field as (typeof deskFacts)[number])
      && !estimateNutrients.has(field)
    )),
  ];
  const estimate = provenance.estimates.find((item) => item.nutrient === fact);

  return (
    <section
      className="space-y-4 rounded-xl border border-border bg-card p-4"
      data-testid={`provenance-panel-${food.id}`}
    >
      {writeDialog}
      {reading ? <LoadBar label={t('Carregando proveniência', 'Loading provenance')} /> : null}
      <h2 className="text-lg font-semibold">{`${t(namePt, nameEn)} · ${label}`}</h2>
      <div className="flex flex-wrap gap-1" data-testid={`provenance-flags-${food.id}`}>
        {provenance.origin === 'manual' ? (
          <Badge variant="secondary" data-testid={`provenance-origin-manual-${food.id}`}>
            {t('criado manualmente', 'created manually')}
          </Badge>
        ) : (
          <Badge variant="info" data-testid={`provenance-origin-imported-${food.id}`}>
            {t('importado', 'imported')}
          </Badge>
        )}
        {provenance.flags.map((flag) => <Badge key={flag} variant="warning">{foodLabel(flag, t)}</Badge>)}
        {provenance.servingMarkedDefault ? <Badge variant="info">{t('porção padrão marcada', 'default serving marked')}</Badge> : null}
        <Badge variant={foodDatumTone(state)}>{foodDatumLabel(state, t)}</Badge>
      </div>
      <div data-testid={`prov-field-${fact}`}>
        <p>{foodDatumLabel(state, t)}</p>
        <p>
          {gap ? missingFact(fact, t) : (
            <>
              {t('Valor em uso', 'Value in use')}
              {': '}
              {factText(food, fact, t)}
            </>
          )}
        </p>
        {snapshot !== null && snapshot !== undefined ? (
          <p>
            {t('Importado', 'Imported')}
            {': '}
            {fact === 'calories' ? measure(snapshot, 'kcal') : String(snapshot)}
          </p>
        ) : null}
        {entry?.confirmed && entry.confirmedBy !== null ? (
          <p className="text-sm text-muted" data-testid={`prov-confirmer-${fact}`}>
            {t('Confirmado por', 'Confirmed by')} {entry.confirmedBy}
            {entry.confirmedAt !== null
              ? ` ${t('em', 'on')} ${new Date(entry.confirmedAt).toLocaleString(t('pt-BR', 'en-US'))}`
              : ''}
          </p>
        ) : null}
        {entry?.published ? (
          <p className="text-sm text-muted" data-testid={`prov-source-${fact}`}>
            {`${entry.published.source} · ${entry.published.reference}`}
            {entry.published.note !== null ? ` · ${entry.published.note}` : ''}
          </p>
        ) : null}
      </div>
      {fact === 'glycemicIndex' && glycemic.length > 0 ? (
        <GlycemicSources options={glycemic} onConfirm={confirmGlycemic} busy={confirmingIndex} />
      ) : null}
      {fact === 'glycemicIndex' && glycemic.length === 0 ? (
        <p>{t('Nenhuma fonte trouxe este dado.', 'No source brought this fact.')}</p>
      ) : null}
      {fact !== 'glycemicIndex' && gap ? (
        <p>{t('Nenhuma fonte trouxe este dado.', 'No source brought this fact.')}</p>
      ) : null}
      {fact !== 'glycemicIndex' && !gap && entry && !entry.confirmed ? (
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            data-testid={`confirm-working-${food.id}`}
            onClick={() => { void confirm('working'); }}
          >
            {t('Confirmar valor em uso', 'Confirm value in use')}
          </Button>
          {snapshot !== null && snapshot !== undefined ? (
            <Button
              type="button"
              variant="outline"
              data-testid={`confirm-snapshot-${food.id}`}
              onClick={() => { void confirm('snapshot'); }}
            >
              {t('Confirmar importado', 'Confirm imported')}
            </Button>
          ) : null}
        </div>
      ) : null}
      {canCorrect ? (
        <form
          onSubmit={acceptCalories}
          className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end"
          data-testid={`calorie-correction-${food.id}`}
        >
          <Field
            label={t('Calorias aceitas', 'Accepted calories')}
            hint={t(
              'O número importado permanece no registro. A importação não calcula este valor.',
              'The imported number stays on the record. The import does not calculate this value.',
            )}
          >
            {(id) => (
              <Input
                id={id}
                type="number"
                min={0}
                step="any"
                required
                value={calorieValue}
                data-testid={`calorie-correction-value-${food.id}`}
                onChange={(event) => setCalorieValue(event.target.value)}
              />
            )}
          </Field>
          <Button
            type="submit"
            data-testid={`calorie-correction-save-${food.id}`}
            aria-label={t(`Aceitar correção de ${namePt}`, `Accept correction of ${nameEn}`)}
          >
            {t('Aceitar correção', 'Accept correction')}
          </Button>
        </form>
      ) : null}
      {canEstimate ? (
        <form
          onSubmit={submitEstimate}
          className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
        >
          <input type="hidden" data-testid={`estimate-nutrient-${food.id}`} value={fact} readOnly />
          <Field label={t('Valor', 'Value')}>
            {(id) => (
              <Input
                id={id}
                type="number"
                required
                data-testid={`estimate-value-${food.id}`}
                value={value}
                onChange={(event) => setValue(event.target.value)}
              />
            )}
          </Field>
          <Field label={t('Mínimo aceito', 'Accepted minimum')}>
            {(id) => (
              <Input
                id={id}
                type="number"
                required
                data-testid={`estimate-min-${food.id}`}
                value={minimum}
                onChange={(event) => setMinimum(event.target.value)}
              />
            )}
          </Field>
          <Field label={t('Máximo aceito', 'Accepted maximum')}>
            {(id) => (
              <Input
                id={id}
                type="number"
                required
                data-testid={`estimate-max-${food.id}`}
                value={maximum}
                onChange={(event) => setMaximum(event.target.value)}
              />
            )}
          </Field>
          <Button
            type="submit"
            variant="secondary"
            data-testid={`estimate-submit-${food.id}`}
            disabled={value === '' || minimum === '' || maximum === ''}
            aria-label={t(`Enviar estimativa de ${namePt}`, `Submit estimate of ${nameEn}`)}
          >
            {t('Enviar estimativa', 'Submit estimate')}
          </Button>
        </form>
      ) : null}
      {estimateError ? (
        <p
          role="alert"
          data-testid={`estimate-error-${food.id}`}
          className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger"
        >
          {estimateError}
        </p>
      ) : null}
      {estimate ? (
        <div data-testid={`estimate-${estimate.nutrient}`} className="flex flex-wrap items-center gap-2">
          <p>
            {t('Estimativa', 'Estimate')}
            {': '}
            {estimate.value}
            {' · '}
            {estimate.state === 'accepted' ? t('aceita', 'accepted') : t('pendente', 'pending')}
          </p>
          {estimate.state === 'pending' ? (
            <Button
              size="sm"
              variant="outline"
              data-testid={`estimate-accept-${estimate.nutrient}`}
              aria-label={t(
                `Aceitar ${label} de ${namePt}`,
                `Accept ${label} of ${nameEn}`,
              )}
              onClick={() => {
                void (async () => {
                  if (!await confirmWrite(t('Aceitar estimativa?', 'Accept estimate?'), `${t(namePt, nameEn)} · ${label}`)) return;
                  try {
                    await api.adminAcceptFoodEstimate(session!.token, food.id, estimate.nutrient);
                    onError(null);
                    await load();
                    onChanged();
                  } catch (failure) {
                    onError(nutritionFailure(failure, t));
                  }
                })();
              }}
            >
              {t('Aceitar', 'Accept')}
            </Button>
          ) : null}
        </div>
      ) : null}
      <div>
        <h3 className="mb-2 font-medium">{t('Outros fatos', 'Other facts')}</h3>
        <ul className="space-y-1" data-testid={`food-fact-list-${food.id}`}>
          {facts.map((field) => {
            const fieldState = foodDatumState(
              field,
              foodWorking(food, field),
              foodSnapshot(food, field),
              food.confirmedFields,
            );
            return (
              <li key={field}>
                <button
                  type="button"
                  data-testid={`food-fact-${field}`}
                  className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1 text-left hover:bg-elevated focus-visible:outline-2 focus-visible:outline-focus"
                  aria-current={field === fact ? 'true' : undefined}
                  onClick={() => onFact(field)}
                >
                  <span>{field === 'servingSizeGrams' ? t('Porção', 'Serving') : foodLabel(field, t)}</span>
                  <Badge variant={foodDatumTone(fieldState)}>{foodDatumLabel(fieldState, t)}</Badge>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

export function defaultFoodFact(food: FoodView, flags: readonly string[] = []): string {
  if (food.glycemicIndex === null) return 'glycemicIndex';
  if (flags.includes('calorie-mismatch')) return 'calories';
  return 'calories';
}
