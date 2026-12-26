import {
  type FormEvent, useCallback, useEffect, useMemo, useState,
} from 'react';
import {
  Archive, Check, Plus, Search, X,
} from 'lucide-react';
import {
  Badge, Button, Field, FilterBar, FilterField, Input, PageHeader, Panel,
  Select, TBody, TD, TH, THead, TR, Table,
} from '@x-nurse/ui';
import {
  ApiFailure, foodCategories, servingUnits,
  type EstimateView, type FoodDraftInput, type FoodView, type ProvenanceView,
} from '@x-nurse/contracts';
import { api } from '../api';
import { useConfirmWrite } from '../confirm-write';
import foodLabel from '../food-labels';
import { useLanguage } from '../language';
import { useOfficeSession } from '../session';

type Translate = (pt: string, en: string) => string;

/** Nutrients the estimate form offers; the full list lives in the domain (008). */
const estimateNutrients = [
  'calories', 'protein', 'carbohydrate', 'fat', 'collagen',
  'vitaminA', 'vitaminC', 'vitaminE', 'vitaminK', 'vitaminD',
  'vitaminB1', 'vitaminB2', 'vitaminB3', 'vitaminB5', 'vitaminB6', 'vitaminB9', 'vitaminB12',
  'iron', 'zinc', 'manganese', 'magnesium', 'calcium', 'phosphorus',
  'potassium', 'sodium', 'selenium', 'copper',
  'leucine', 'isoleucine', 'valine', 'threonine', 'lysine', 'methionine',
] as const;

const draftNutrients = ['calories', 'protein', 'carbohydrate', 'fat'] as const;

/** Labels of the nutrients a new food starts with, with the unit of the stored value. */
function draftNutrientLabel(nutrient: (typeof draftNutrients)[number], t: Translate): string {
  const labels: Record<(typeof draftNutrients)[number], [string, string]> = {
    calories: ['Calorias (kcal)', 'Calories (kcal)'],
    protein: ['Proteína (g)', 'Protein (g)'],
    carbohydrate: ['Carboidrato (g)', 'Carbohydrate (g)'],
    fat: ['Gordura (g)', 'Fat (g)'],
  };
  const [pt, en] = labels[nutrient];
  return t(pt, en);
}

/** The message for a refused estimate, keyed by the domain reason (008/FR-012). */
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

/** The message for a refused nutrition admin call, in the interface language. */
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

/** The provenance state badges of one field (003/FR-031). The imported badge needs the
 * food-level origin evidence: a manual creation never carries it, no matter what the
 * snapshot column holds (XNU-123). */
function fieldBadges(
  field: ProvenanceView['fields'][number],
  origin: ProvenanceView['origin'],
  t: Translate,
) {
  const badges = [];
  if (field.working !== null) {
    badges.push(<Badge key="working" variant="info">{t('valor de trabalho', 'working value')}</Badge>);
  }
  if (origin === 'imported' && field.snapshot !== null) {
    badges.push(<Badge key="snapshot" variant="secondary">{t('importado', 'imported')}</Badge>);
  }
  if (field.confirmed) {
    badges.push(<Badge key="confirmed" variant="success">{t('confirmado', 'confirmed')}</Badge>);
  }
  if (field.conflict) {
    badges.push(<Badge key="conflict" variant="warning">{t('em conflito', 'in conflict')}</Badge>);
  }
  if (field.gap) {
    badges.push(<Badge key="gap" variant="danger">{t('sem dado', 'no data')}</Badge>);
  }
  if (field.published !== null) {
    badges.push(field.published.closest
      ? <Badge key="published" variant="secondary">{t('tabela, linha mais próxima', 'table, closest row')}</Badge>
      : <Badge key="published" variant="success">{t('tabela publicada', 'published table')}</Badge>);
  }
  return badges;
}

function EstimateRow({
  estimate, foodId, foodNamePt, foodNameEn, onChanged, onError,
}: {
  estimate: EstimateView;
  foodId: string;
  foodNamePt: string;
  foodNameEn: string;
  onChanged: () => void;
  onError: (message: string | null) => void;
}) {
  const { session } = useOfficeSession();
  const { t } = useLanguage();
  const { confirmWrite, writeDialog } = useConfirmWrite();
  const accept = async () => {
    if (!await confirmWrite(t('Aceitar estimativa?', 'Accept estimate?'), `${t(foodNamePt, foodNameEn)} · ${foodLabel(estimate.nutrient, t)}`)) return;
    try {
      await api.adminAcceptFoodEstimate(session!.token, foodId, estimate.nutrient);
      onError(null);
      onChanged();
    } catch (failure) {
      onError(nutritionFailure(failure, t));
    }
  };
  return (
    <TR data-testid={`estimate-${estimate.nutrient}`}>
      {writeDialog}
      <TD>{foodLabel(estimate.nutrient, t)}</TD>
      <TD>{estimate.value} ({t('mín', 'min')} {estimate.minimum}, {t('máx', 'max')} {estimate.maximum})</TD>
      <TD>
        <Badge variant={estimate.state === 'accepted' ? 'success' : 'warning'}>
          {estimate.state === 'accepted' ? t('aceita', 'accepted') : t('pendente', 'pending')}
        </Badge>
      </TD>
      <TD>
        {estimate.state === 'pending' ? (
          <Button
            size="sm"
            variant="outline"
            data-testid={`estimate-accept-${estimate.nutrient}`}
            aria-label={t(
              `Aceitar ${foodLabel(estimate.nutrient, t)} de ${foodNamePt}`,
              `Accept ${foodLabel(estimate.nutrient, t)} of ${foodNameEn}`,
            )}
            onClick={() => { void accept(); }}
          >
            <Check /> {t('Aceitar', 'Accept')}
          </Button>
        ) : null}
      </TD>
    </TR>
  );
}

type GlycemicSource = NonNullable<ProvenanceView['glycemicOptions']>[number];

/** 003/FR-031: matching values can still come from different imports. */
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
      <h3 className="font-semibold">{t('Índice glicêmico', 'Glycemic index')}</h3>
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
                <Check aria-hidden /> {t(`Confirmar ${option.value}`, `Confirm ${option.value}`)}
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

function ProvenancePanel({ food, onChanged, onError }: {
  food: FoodView;
  onChanged: () => void;
  onError: (message: string | null) => void;
}) {
  const { session } = useOfficeSession();
  const { t } = useLanguage();
  const { confirmWrite, writeDialog } = useConfirmWrite();
  const [provenance, setProvenance] = useState<ProvenanceView | null>(null);
  const [confirmingIndex, setConfirmingIndex] = useState(false);
  const [field, setField] = useState('');
  const [chosen, setChosen] = useState<'' | 'working' | 'snapshot'>('');
  const [nutrient, setNutrient] = useState('');
  const [value, setValue] = useState('');
  const [minimum, setMinimum] = useState('');
  const [maximum, setMaximum] = useState('');
  const [estimateError, setEstimateError] = useState<string | null>(null);
  const [calorieValue, setCalorieValue] = useState('');
  const namePt = food.namePt || food.nameEn || food.id;
  const nameEn = food.nameEn || food.namePt || food.id;

  const load = useCallback(async () => {
    if (!session) {
      return;
    }
    try {
      setProvenance(await api.adminFoodProvenance(session.token, food.id));
      onError(null);
    } catch (failure) {
      onError(nutritionFailure(failure, t));
    }
  }, [session, food.id, onError, t]);
  useEffect(() => { void load(); }, [load]);

  const confirm = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (chosen === '') {
      return;
    }
    if (!await confirmWrite(t('Confirmar valor?', 'Confirm value?'), `${t(namePt, nameEn)} · ${foodLabel(field, t)}`)) return;
    try {
      await api.adminConfirmFoodField(session!.token, food.id, { field, chosen });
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
    if (nutrient === '') {
      return;
    }
    if (!await confirmWrite(t('Enviar estimativa?', 'Submit estimate?'), `${t(namePt, nameEn)} · ${foodLabel(nutrient, t)}`)) return;
    setEstimateError(null);
    try {
      await api.adminSubmitFoodEstimate(session!.token, food.id, {
        nutrient,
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
      // The refusal explanation stays next to the estimate form (009/FR-008).
      setEstimateError(nutritionFailure(failure, t));
    }
  };

  if (!provenance) {
    return <p className="text-sm text-subtle">{t('Carregando proveniência…', 'Loading provenance…')}</p>;
  }
  // XNU-127 (003/FR-031, 008/FR-014): confirmation is explicit, never automatic, and not
  // limited to conflicts — every present, still unconfirmed value is offered, so a manually
  // created food can become publishable. Gap fields (no working value) stay out: FR-012
  // fills a null only by a typed number or an accepted estimate.
  const confirmable = provenance.fields.filter(
    (entry) => entry.working !== null && !entry.confirmed,
  );
  const caloriesField = provenance.fields.find((entry) => entry.field === 'calories');
  const canCorrect = provenance.flags.includes('calorie-mismatch')
    && caloriesField !== undefined
    && !caloriesField.confirmed;

  return (
    <div className="space-y-4" data-testid={`provenance-panel-${food.id}`}>
      {writeDialog}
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
      </div>
      {provenance.glycemicOptions?.length ? (
        <GlycemicSources
          options={provenance.glycemicOptions}
          onConfirm={confirmGlycemic}
          busy={confirmingIndex}
        />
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
      <Table>
        <THead>
          <TR><TH>{t('Campo', 'Field')}</TH><TH>{t('Valor de trabalho', 'Working value')}</TH><TH>{t('Importado', 'Imported')}</TH><TH>{t('Estado', 'State')}</TH></TR>
        </THead>
        <TBody>
          {provenance.fields.map((entry) => (
            <TR key={entry.field} data-testid={`prov-field-${entry.field}`}>
              <TD>{foodLabel(entry.field, t)}</TD>
              <TD>{entry.working ?? '—'}</TD>
              <TD>{entry.snapshot ?? '—'}</TD>
              <TD>
                <div className="flex flex-wrap gap-1">{fieldBadges(entry, provenance.origin, t)}</div>
                {entry.confirmed && entry.confirmedBy !== null ? (
                  <p className="mt-1 text-xs opacity-70" data-testid={`prov-confirmer-${entry.field}`}>
                    {t('Confirmado por', 'Confirmed by')} {entry.confirmedBy}
                    {entry.confirmedAt !== null
                      ? ` ${t('em', 'on')} ${new Date(entry.confirmedAt).toLocaleString(t('pt-BR', 'en-US'))}`
                      : ''}
                  </p>
                ) : null}
                {entry.published !== null ? (
                  <p className="mt-1 text-xs opacity-70" data-testid={`prov-source-${entry.field}`}>
                    {`${entry.published.source} · ${entry.published.reference}`}
                    {entry.published.note !== null ? ` · ${entry.published.note}` : ''}
                  </p>
                ) : null}
              </TD>
            </TR>
          ))}
        </TBody>
      </Table>
      <form onSubmit={confirm} className="grid gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end">
        <Field label={t('Confirmar campo', 'Confirm field')}>
          {(id) => (
            <Select
              id={id}
              data-testid={`confirm-field-${food.id}`}
              value={field}
              onChange={(event) => setField(event.target.value)}
              required
            >
              <option value="">{t('Escolha o campo…', 'Choose the field…')}</option>
              {confirmable.map((entry) => (
                <option key={entry.field} value={entry.field}>{foodLabel(entry.field, t)}</option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t('Valor escolhido', 'Chosen value')}>
          {(id) => (
            <Select
              id={id}
              data-testid={`confirm-chosen-${food.id}`}
              value={chosen}
              required
              onChange={(event) => setChosen(event.target.value as '' | 'working' | 'snapshot')}
            >
              <option value="">{t('Escolha', 'Choose')}</option>
              <option value="working">{t('valor de trabalho', 'working value')}</option>
              <option value="snapshot">{t('importado', 'imported')}</option>
            </Select>
          )}
        </Field>
        <Button
          type="submit"
          variant="outline"
          data-testid={`confirm-save-${food.id}`}
          disabled={!field || chosen === ''}
          aria-label={t(`Confirmar ${namePt}`, `Confirm ${nameEn}`)}
        >
          <Check /> {t('Confirmar', 'Confirm')}
        </Button>
      </form>
      <form
        onSubmit={submitEstimate}
        className="grid gap-3 sm:grid-cols-[1fr_auto_auto_auto_auto] sm:items-end"
      >
        <Field label={t('Nutriente da estimativa', 'Estimate nutrient')}>
          {(id) => (
            <Select
              id={id}
              data-testid={`estimate-nutrient-${food.id}`}
              value={nutrient}
              required
              onChange={(event) => setNutrient(event.target.value)}
            >
              <option value="">{t('Escolha', 'Choose')}</option>
              {estimateNutrients.map((key) => (
                <option key={key} value={key}>{foodLabel(key, t)}</option>
              ))}
            </Select>
          )}
        </Field>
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
          disabled={nutrient === '' || value === '' || minimum === '' || maximum === ''}
          aria-label={t(`Enviar estimativa de ${namePt}`, `Submit estimate of ${nameEn}`)}
        >
          <Plus /> {t('Enviar estimativa', 'Submit estimate')}
        </Button>
      </form>
      {estimateError ? (
        <p
          role="alert"
          data-testid={`estimate-error-${food.id}`}
          className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger"
        >
          {estimateError}
        </p>
      ) : null}
      {provenance.estimates.length > 0 ? (
        <Table>
          <THead>
            <TR><TH>{t('Nutriente', 'Nutrient')}</TH><TH>{t('Estimativa', 'Estimate')}</TH><TH>{t('Estado', 'State')}</TH><TH>{t('Ações', 'Actions')}</TH></TR>
          </THead>
          <TBody>
            {provenance.estimates.map((estimate) => (
              <EstimateRow
                key={estimate.nutrient}
                estimate={estimate}
                foodId={food.id}
                foodNamePt={namePt}
                foodNameEn={nameEn}
                onChanged={() => { void load().then(onChanged); }}
                onError={onError}
              />
            ))}
          </TBody>
        </Table>
      ) : null}
    </div>
  );
}

function FoodRow({ food, onChanged, onError }: {
  food: FoodView;
  onChanged: () => void;
  onError: (message: string | null) => void;
}) {
  const { session } = useOfficeSession();
  const { t } = useLanguage();
  const { confirmWrite, writeDialog } = useConfirmWrite();
  const [namePt, setNamePt] = useState(food.namePt ?? '');
  const [nameEn, setNameEn] = useState(food.nameEn ?? '');
  const [open, setOpen] = useState(false);

  const run = async (label: string, action: () => Promise<unknown>, destructive = false) => {
    const target = t(food.namePt || food.nameEn || food.id, food.nameEn || food.namePt || food.id);
    if (!await confirmWrite(label, target, destructive)) return;
    try {
      await action();
      onError(null);
      onChanged();
    } catch (failure) {
      onError(nutritionFailure(failure, t));
    }
  };

  return (
    <>
      {writeDialog}
      <TR data-testid={`food-row-${food.id}`}>
        <TD>
          <Input
            aria-label={t('Nome em português', 'Name in Portuguese')}
            data-testid={`food-name-pt-${food.id}`}
            value={namePt}
            onChange={(event) => setNamePt(event.target.value)}
          />
          <Input
            aria-label={t('Nome em inglês', 'Name in English')}
            data-testid={`food-name-en-${food.id}`}
            className="mt-1"
            value={nameEn}
            onChange={(event) => setNameEn(event.target.value)}
          />
        </TD>
        <TD className="text-muted">{foodLabel(food.category, t)}</TD>
        <TD>
          <div className="flex flex-wrap gap-1">
            {food.flags.map((flag) => <Badge key={flag} variant="warning">{foodLabel(flag, t)}</Badge>)}
            {food.retired ? <Badge variant="secondary">{t('aposentado', 'retired')}</Badge> : <Badge variant="success">{t('ativo', 'active')}</Badge>}
          </div>
        </TD>
        <TD>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              data-testid={`save-food-${food.id}`}
              disabled={food.retired || (!namePt.trim() && !nameEn.trim())}
              aria-label={t(
                `Salvar ${food.namePt || food.nameEn || food.id}`,
                `Save ${food.nameEn || food.namePt || food.id}`,
              )}
              onClick={() => void run(t('Salvar alimento?', 'Save food?'), () => api.adminEditFood(session!.token, food.id, {
                namePt: namePt.trim() || null,
                nameEn: nameEn.trim() || null,
              }))}
            >
              <Check /> {t('Salvar', 'Save')}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              data-testid={`provenance-${food.id}`}
              aria-label={t(
                `Proveniência de ${food.namePt || food.nameEn || food.id}`,
                `Provenance of ${food.nameEn || food.namePt || food.id}`,
              )}
              onClick={() => setOpen((current) => !current)}
            >
              {t('Proveniência', 'Provenance')}
            </Button>
            {food.retired ? null : (
              <Button
                size="sm"
                variant="ghost"
                data-testid={`retire-food-${food.id}`}
                aria-label={t(
                  `Aposentar ${food.namePt || food.nameEn || food.id}`,
                  `Retire ${food.nameEn || food.namePt || food.id}`,
                )}
                onClick={() => void run(t('Aposentar alimento?', 'Retire food?'), () => api.adminRetireFood(session!.token, food.id), true)}
              >
                <Archive /> {t('Aposentar', 'Retire')}
              </Button>
            )}
          </div>
        </TD>
      </TR>
      {open ? (
        <TR>
          <TD colSpan={4}>
            <ProvenancePanel food={food} onChanged={onChanged} onError={onError} />
          </TD>
        </TR>
      ) : null}
    </>
  );
}

/** Folds case and accents so "acai" finds "Açaí". */
function folded(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('pt-BR');
}

function CreateFoodCard({ onChanged, onError, onClose }: {
  onChanged: () => void;
  onError: (message: string | null) => void;
  onClose: () => void;
}) {
  const { session } = useOfficeSession();
  const { t } = useLanguage();
  const { confirmWrite, writeDialog } = useConfirmWrite();
  const [namePt, setNamePt] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [category, setCategory] = useState('');
  const [servingUnit, setServingUnit] = useState('');
  const [servingSize, setServingSize] = useState('');
  const [nutrients, setNutrients] = useState<Record<string, string>>({});

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values: Record<string, number | null> = {};
    draftNutrients.forEach((key) => {
      const raw = nutrients[key] ?? '';
      if (raw.trim() !== '') {
        values[key] = Number(raw);
      }
    });
    if (category === '' || servingUnit === '') {
      return;
    }
    if (!await confirmWrite(t('Criar alimento?', 'Create food?'), t(namePt || nameEn, nameEn || namePt))) return;
    try {
      await api.adminCreateFood(session!.token, {
        namePt: namePt.trim() || null,
        nameEn: nameEn.trim() || null,
        category: category as FoodDraftInput['category'],
        servingUnit: servingUnit as FoodDraftInput['servingUnit'],
        servingSizeGrams: servingSize.trim() === '' ? null : Number(servingSize),
        nutrients: values,
      });
      setNamePt('');
      setNameEn('');
      setCategory('');
      setServingUnit('');
      setServingSize('');
      setNutrients({});
      onError(null);
      onChanged();
    } catch (failure) {
      onError(nutritionFailure(failure, t));
    }
  };

  return (
    <Panel
      title={t('Novo alimento', 'New food')}
      description={t('O alimento nasce no catálogo com a proveniência do operador.', 'The food enters the catalog with the operator provenance.')}
      testId="create-food"
      actions={(
        <Button type="button" variant="ghost" size="icon" aria-label={t('Fechar novo alimento', 'Close new food')} onClick={onClose}>
          <X />
        </Button>
      )}
    >
      {writeDialog}
      <div className="px-5 pb-5">
        <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
          <Field label={t('Nome em português', 'Name in Portuguese')}>
            {(id) => (
              <Input
                id={id}
                data-testid="create-name-pt"
                value={namePt}
                onChange={(event) => setNamePt(event.target.value)}
              />
            )}
          </Field>
          <Field label={t('Nome em inglês', 'Name in English')}>
            {(id) => (
              <Input
                id={id}
                data-testid="create-name-en"
                value={nameEn}
                onChange={(event) => setNameEn(event.target.value)}
              />
            )}
          </Field>
          <Field label={t('Categoria', 'Category')}>
            {(id) => (
              <Select
                id={id}
                data-testid="create-category"
                value={category}
                required
                onChange={(event) => setCategory(event.target.value)}
              >
                <option value="">{t('Escolha', 'Choose')}</option>
                {foodCategories.map((name) => (
                  <option key={name} value={name}>{foodLabel(name, t)}</option>
                ))}
              </Select>
            )}
          </Field>
          <Field label={t('Unidade da porção', 'Serving unit')}>
            {(id) => (
              <Select
                id={id}
                data-testid="create-serving-unit"
                value={servingUnit}
                required
                onChange={(event) => setServingUnit(event.target.value)}
              >
                <option value="">{t('Escolha', 'Choose')}</option>
                {servingUnits.map((unit) => (
                  <option key={unit} value={unit}>{foodLabel(unit, t)}</option>
                ))}
              </Select>
            )}
          </Field>
          <Field label={t('Gramas da porção', 'Serving grams')}>
            {(id) => (
              <Input
                id={id}
                type="number"
                data-testid="create-serving-size"
                value={servingSize}
                onChange={(event) => setServingSize(event.target.value)}
              />
            )}
          </Field>
          {draftNutrients.map((key) => (
            <Field key={key} label={draftNutrientLabel(key, t)}>
              {(id) => (
                <Input
                  id={id}
                  type="number"
                  data-testid={`create-nutrient-${key}`}
                  value={nutrients[key] ?? ''}
                  onChange={(event) => setNutrients((current) => ({
                    ...current,
                    [key]: event.target.value,
                  }))}
                />
              )}
            </Field>
          ))}
          <div className="sm:col-span-2">
            <Button
              type="submit"
              data-testid="create-submit"
              disabled={(!namePt.trim() && !nameEn.trim()) || category === '' || servingUnit === ''}
            >
              <Plus /> {t('Criar alimento', 'Create food')}
            </Button>
          </div>
        </form>
      </div>
    </Panel>
  );
}

/** Nutrition backoffice (008/T-105): food catalog provenance, estimates, and confirmation. */
export function NutritionAdminPage() {
  const { session } = useOfficeSession();
  const { t } = useLanguage();
  const [foods, setFoods] = useState<FoodView[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [query, setQuery] = useState('');
  const shown = useMemo(() => {
    const wanted = folded(query.trim());
    return (foods ?? []).filter((food) => !wanted
      || folded(`${food.namePt ?? ''} ${food.nameEn ?? ''}`).includes(wanted));
  }, [foods, query]);

  const load = useCallback(async () => {
    if (!session) {
      return;
    }
    try {
      setFoods(await api.adminNutritionFoods(session.token));
      setError(null);
    } catch (failure) {
      setError(nutritionFailure(failure, t));
    }
  }, [session, t]);
  useEffect(() => { void load(); }, [load]);

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('Alimentos', 'Foods')}
        description={t('Catálogo compartilhado: nomes, proveniência, conflitos e estimativas.', 'Shared catalog: names, provenance, conflicts, and estimates.')}
        actions={creating ? null : (
          <Button type="button" onClick={() => setCreating(true)}>
            <Plus /> {t('Novo alimento', 'New food')}
          </Button>
        )}
      />
      {error ? (
        <p
          role="alert"
          data-testid="nutrition-admin-error"
          className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger"
        >
          {error}
        </p>
      ) : null}
      {creating ? (
        <CreateFoodCard
          onChanged={() => { void load(); }}
          onError={setError}
          onClose={() => setCreating(false)}
        />
      ) : null}
      <FilterBar label={t('Busca de alimentos', 'Food search')}>
        <FilterField label={t('Buscar por nome em português ou inglês', 'Search by name in Portuguese or English')} grow>
          {(id) => (
            <span className="relative block">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle" aria-hidden />
              <Input
                id={id}
                type="search"
                className="h-9 pl-9"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t('ex.: abacate', 'e.g.: avocado')}
              />
            </span>
          )}
        </FilterField>
        <p className="self-end pb-2 text-sm text-muted" data-testid="food-count" aria-live="polite">
          {foods ? t(`${shown.length} de ${foods.length} alimentos`, `${shown.length} of ${foods.length} foods`) : t('Carregando…', 'Loading…')}
        </p>
      </FilterBar>
      <Panel title={t('Catálogo de alimentos', 'Food catalog')}>
        <Table>
          <THead>
            <TR><TH>{t('Nomes', 'Names')}</TH><TH>{t('Categoria', 'Category')}</TH><TH>{t('Estado', 'State')}</TH><TH>{t('Ações', 'Actions')}</TH></TR>
          </THead>
          <TBody>
            {shown.map((food) => (
              <FoodRow
                key={`${food.id}-${food.retired ? 'r' : 'a'}-${food.confirmedFields.filter((field) => field !== 'glycemicIndex').join()}`}
                food={food}
                onChanged={() => { void load(); }}
                onError={setError}
              />
            ))}
          </TBody>
        </Table>
        {foods?.length === 0 ? (
          <p className="px-5 pb-5 text-sm text-subtle">{t('Nenhum alimento no catálogo ainda.', 'No food in the catalog yet.')}</p>
        ) : null}
        {foods && foods.length > 0 && shown.length === 0 ? (
          <p className="px-5 pb-5 text-sm text-subtle">{t('Nenhum alimento com esse nome.', 'No food with that name.')}</p>
        ) : null}
      </Panel>
    </div>
  );
}
