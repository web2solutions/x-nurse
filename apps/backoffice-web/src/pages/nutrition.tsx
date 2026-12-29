import {
  type FormEvent, useCallback, useEffect, useMemo, useRef, useState,
} from 'react';
import { Link, useSearchParams } from 'react-router';
import {
  Archive, Check, Plus, Search, X,
} from 'lucide-react';
import {
  Badge, Button, CrudGrid, Field, FilterBar, FilterField, Input, PageHeader, Panel,
  Select, Tabs, type Column,
} from '@x-nurse/ui';
import {
  ApiFailure, foodCategories, servingUnits,
  type FoodDraftInput, type FoodView,
} from '@x-nurse/contracts';
import { FoodCatalogArt } from './catalog-art';
import { api } from '../api';
import { useConfirmWrite } from '../confirm-write';
import foodLabel from '../food-labels';
import { useLanguage } from '../language';
import { useOfficeTrailLabel } from '../office-trail';
import { useOfficeSession } from '../session';
import { DeskCounts } from './desk-grid';
import { DeskSkeleton, LoadBar } from '../load-state';
import {
  foodDatumLabel, foodDatumState, foodDatumTone, listGap, measure, missingFact,
} from './desk-labels';
import { defaultFoodFact, FoodFactPanel } from './food-fact-panel';

type Translate = (pt: string, en: string) => string;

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

function FoodActions({
  food, provenanceOpen, onProvenance, onChanged, onError,
}: {
  food: FoodView;
  provenanceOpen: boolean;
  onProvenance: () => void;
  onChanged: () => void;
  onError: (message: string | null) => void;
}) {
  const { session } = useOfficeSession();
  const { t } = useLanguage();
  const { confirmWrite, writeDialog } = useConfirmWrite();
  const retire = async () => {
    const target = t(food.namePt || food.nameEn || food.id, food.nameEn || food.namePt || food.id);
    if (!await confirmWrite(t('Aposentar alimento?', 'Retire food?'), target, true)) return;
    try {
      await api.adminRetireFood(session!.token, food.id);
      onError(null);
      onChanged();
    } catch (failure) {
      onError(nutritionFailure(failure, t));
    }
  };
  return (
    <div className="flex gap-2">
      {writeDialog}
      <Button
        size="sm"
        variant="ghost"
        data-testid={`provenance-${food.id}`}
        aria-expanded={provenanceOpen}
        aria-label={t(
          `Proveniência de ${food.namePt || food.nameEn || food.id}`,
          `Provenance of ${food.nameEn || food.namePt || food.id}`,
        )}
        onClick={onProvenance}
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
          onClick={() => { void retire(); }}
        >
          <Archive /> {t('Aposentar', 'Retire')}
        </Button>
      )}
    </div>
  );
}

function nutrientText(value: number | null | undefined, gap: string, unit?: string): string {
  if (value === null || value === undefined) return gap;
  return unit ? measure(value, unit) : String(value);
}

function servingText(food: FoodView, gap: string): string {
  if (food.servingSizeGrams === null) return gap;
  return `${food.servingSizeGrams} ${food.servingUnit ?? ''}`.trim();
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

function FoodDatum({
  food, field, text, onState,
}: {
  food: FoodView;
  field: string;
  text: string;
  onState: (food: FoodView, field: string) => void;
}) {
  const { t } = useLanguage();
  const state = foodDatumState(
    field,
    foodWorking(food, field),
    foodSnapshot(food, field),
    food.confirmedFields,
  );
  return (
    <span className="inline-flex flex-col items-start gap-0.5">
      <span>{text}</span>
      <button
        type="button"
        className="rounded focus-visible:outline-2 focus-visible:outline-focus"
        onClick={() => onState(food, field)}
      >
        <Badge variant={foodDatumTone(state)}>{foodDatumLabel(state, t)}</Badge>
      </button>
    </span>
  );
}

function FoodRow({
  food, provenanceOpen, onProvenance, onFact, onChanged, onError,
}: {
  food: FoodView;
  provenanceOpen: boolean;
  onProvenance: () => void;
  onFact: (field: string) => void;
  onChanged: () => void;
  onError: (message: string | null) => void;
}) {
  const { session } = useOfficeSession();
  const { t } = useLanguage();
  const { confirmWrite, writeDialog } = useConfirmWrite();
  const [namePt, setNamePt] = useState(food.namePt ?? '');
  const [nameEn, setNameEn] = useState(food.nameEn ?? '');
  const [tab, setTab] = useState<'view' | 'edit' | 'proveniencia'>('view');
  useEffect(() => {
    if (provenanceOpen) setTab('proveniencia');
  }, [provenanceOpen]);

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
    <div className="space-y-3" data-testid={`food-detail-${food.id}`}>
      {writeDialog}
      <FoodActions
        food={food}
        provenanceOpen={provenanceOpen}
        onProvenance={onProvenance}
        onChanged={onChanged}
        onError={onError}
      />
      <Tabs
        label={t('Linha do alimento', 'Food row')}
        value={tab}
        onChange={(next) => {
          setTab(next);
          if (next === 'proveniencia' && !provenanceOpen) onProvenance();
          if (next !== 'proveniencia' && provenanceOpen) onProvenance();
        }}
        tabs={[
          { id: 'view', label: t('Dados', 'Data') },
          { id: 'edit', label: t('Edição', 'Edit') },
          { id: 'proveniencia', label: t('Proveniência', 'Provenance') },
        ]}
      />
      {tab === 'view' ? (
        <dl className="grid gap-3 sm:grid-cols-2">
          <div><dt className="text-xs text-muted">{t('Nome em português', 'Name in Portuguese')}</dt><dd>{food.namePt || t('Sem nome em português', 'No Portuguese name')}</dd></div>
          <div><dt className="text-xs text-muted">{t('Nome em inglês', 'Name in English')}</dt><dd>{food.nameEn || t('Sem nome em inglês', 'No English name')}</dd></div>
          <div><dt className="text-xs text-muted">{t('Categoria', 'Category')}</dt><dd>{foodLabel(food.category, t)}</dd></div>
          <div><dt className="text-xs text-muted">{t('Estado', 'State')}</dt><dd>{food.retired ? t('aposentado', 'retired') : t('ativo', 'active')}</dd></div>
          <div>
            <dt className="text-xs text-muted">{t('Porção', 'Serving')}</dt>
            <dd>
              <FoodDatum
                food={food}
                field="servingSizeGrams"
                text={servingText(food, missingFact('serving', t))}
                onState={(_food, next) => onFact(next)}
              />
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">{t('Calorias', 'Calories')}</dt>
            <dd>
              <FoodDatum
                food={food}
                field="calories"
                text={nutrientText(food.working.calories, missingFact('calories', t), 'kcal')}
                onState={(_food, next) => onFact(next)}
              />
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">{t('Proteína', 'Protein')}</dt>
            <dd>
              <FoodDatum
                food={food}
                field="protein"
                text={nutrientText(food.working.protein, missingFact('protein', t), 'g')}
                onState={(_food, next) => onFact(next)}
              />
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">{t('Carboidrato', 'Carbohydrate')}</dt>
            <dd>
              <FoodDatum
                food={food}
                field="carbohydrate"
                text={nutrientText(food.working.carbohydrate, missingFact('carbohydrate', t), 'g')}
                onState={(_food, next) => onFact(next)}
              />
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">{t('Gordura', 'Fat')}</dt>
            <dd>
              <FoodDatum
                food={food}
                field="fat"
                text={nutrientText(food.working.fat, missingFact('fat', t), 'g')}
                onState={(_food, next) => onFact(next)}
              />
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">{t('Fibra', 'Fiber')}</dt>
            <dd>
              <FoodDatum
                food={food}
                field="fiber"
                text={food.working.fiber === null || food.working.fiber === undefined
                  ? missingFact('fiber', t)
                  : nutrientText(food.working.fiber, missingFact('fiber', t), 'g')}
                onState={(_food, next) => onFact(next)}
              />
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted">{t('Índice glicêmico', 'Glycemic index')}</dt>
            <dd>
              <FoodDatum
                food={food}
                field="glycemicIndex"
                text={nutrientText(food.glycemicIndex, missingFact('glycemicIndex', t))}
                onState={(_food, next) => onFact(next)}
              />
            </dd>
          </div>
        </dl>
      ) : null}
      {tab === 'edit' ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <dl className="grid gap-3 sm:col-span-2 sm:grid-cols-3">
            <div><dt className="text-xs text-muted">{t('Porção', 'Serving')}</dt><dd>{servingText(food, missingFact('serving', t))}</dd></div>
            <div><dt className="text-xs text-muted">{t('Calorias', 'Calories')}</dt><dd>{nutrientText(food.working.calories, missingFact('calories', t))}</dd></div>
            <div><dt className="text-xs text-muted">{t('Proteína', 'Protein')}</dt><dd>{nutrientText(food.working.protein, missingFact('protein', t))}</dd></div>
            <div><dt className="text-xs text-muted">{t('Carboidrato', 'Carbohydrate')}</dt><dd>{nutrientText(food.working.carbohydrate, missingFact('carbohydrate', t))}</dd></div>
            <div><dt className="text-xs text-muted">{t('Gordura', 'Fat')}</dt><dd>{nutrientText(food.working.fat, missingFact('fat', t))}</dd></div>
            <div><dt className="text-xs text-muted">{t('Fibra', 'Fiber')}</dt><dd>{food.working.fiber === null || food.working.fiber === undefined ? missingFact('fiber', t) : nutrientText(food.working.fiber, missingFact('fiber', t), 'g')}</dd></div>
            <div><dt className="text-xs text-muted">{t('Índice glicêmico', 'Glycemic index')}</dt><dd>{nutrientText(food.glycemicIndex, missingFact('glycemicIndex', t))}</dd></div>
          </dl>
          <p className="text-xs text-muted sm:col-span-2">
            {t(
              'O diário usa estes números. Um nutriente muda pela confirmação da proveniência ou pela estimativa de uma lacuna.',
              'The diary uses these numbers. A nutrient changes by provenance confirmation or by an estimate of a gap.',
            )}
          </p>
          <div className="sm:col-span-2">
            <Button type="button" size="sm" variant="outline" onClick={onProvenance}>
              {t('Corrigir nutriente', 'Correct a nutrient')}
            </Button>
          </div>
          <label className="block min-w-0">
            <span className="mb-1 block text-xs text-muted">{t('Nome em português', 'Name in Portuguese')}</span>
            <Input
              aria-label={t('Nome em português', 'Name in Portuguese')}
              data-testid={`food-name-pt-${food.id}`}
              value={namePt}
              onChange={(event) => setNamePt(event.target.value)}
            />
          </label>
          <label className="block min-w-0">
            <span className="mb-1 block text-xs text-muted">{t('Nome em inglês', 'Name in English')}</span>
            <Input
              aria-label={t('Nome em inglês', 'Name in English')}
              data-testid={`food-name-en-${food.id}`}
              value={nameEn}
              onChange={(event) => setNameEn(event.target.value)}
            />
          </label>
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
        </div>
      ) : null}
      {tab === 'proveniencia' && provenanceOpen ? (
        <p className="text-sm text-muted">
          {t('O painel mostra o fato escolhido.', 'The panel shows the chosen fact.')}
        </p>
      ) : null}
    </div>
  );
}

/** Folds case and accents so "acai" finds "Açaí". */
function folded(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('pt-BR');
}

function foodGap(food: FoodView): boolean {
  return food.servingSizeGrams === null
    || food.working.calories === null
    || food.working.protein === null
    || food.working.carbohydrate === null
    || food.working.fat === null;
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
  const [reading, setReading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [params, setParams] = useSearchParams();
  const lacuna = params.get('lacuna');
  const leitura = params.get('leitura');
  const uso = params.get('uso');
  const factFoodId = params.get('alimento');
  const factKey = params.get('fato');
  const [query, setQuery] = useState(params.get('q') ?? '');
  const [category, setCategory] = useState(params.get('categoria') ?? '');
  const [diaryIds, setDiaryIds] = useState<Set<string> | null>(null);
  const [onlyGap, setOnlyGap] = useState(lacuna === 'macros');
  const [onlyRetired, setOnlyRetired] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(factFoodId);
  const [factReload, setFactReload] = useState(0);
  const openFact = (food: FoodView, field: string) => {
    setExpanded(food.id);
    setFactReload((count) => count + 1);
    const copy = new URLSearchParams(params);
    copy.set('alimento', food.id);
    copy.set('fato', field);
    setParams(copy, { replace: true });
  };
  const factFood = (foods ?? []).find((food) => food.id === factFoodId) ?? null;
  const shown = useMemo(() => {
    const wanted = folded(query.trim());
    return (foods ?? []).filter((food) => (
      (category === '' || food.category === category)
      && (!wanted || folded(`${food.namePt ?? ''} ${food.nameEn ?? ''}`).includes(wanted))
      && (!onlyRetired || food.retired)
      && (!onlyGap || foodGap(food))
      && (lacuna !== 'ig' || food.glycemicIndex === null)
      && (lacuna !== 'confirmacao' || food.confirmedFields.length === 0)
      && (leitura !== 'sem-nome' || !(food.namePt ?? '').trim())
      && (uso !== 'diario' || (diaryIds?.has(food.id) ?? false))
      && (uso !== 'fora' || (diaryIds !== null && !diaryIds.has(food.id) && Boolean((food.namePt ?? '').trim())))
    ));
  }, [foods, query, category, onlyGap, onlyRetired, lacuna, leitura, uso, diaryIds]);

  const inputsNow = useRef({ session, t, uso });
  inputsNow.current = { session, t, uso };
  const operatorEmail = session?.email ?? null;
  const readScope = useMemo(() => ({
    operatorEmail, active: true, generation: 0,
  }), [operatorEmail]);
  const load = useCallback(async () => {
    const { session: owner, t: translate, uso: selectedUse } = inputsNow.current;
    if (!readScope.active || !owner || owner.email !== readScope.operatorEmail) {
      return;
    }
    readScope.generation += 1;
    const { generation } = readScope;
    const current = () => readScope.active && generation === readScope.generation;
    setReading(true);
    try {
      const list = await api.adminNutritionFoods(owner.token);
      if (!current()) return;
      setFoods(list);
      if (selectedUse === 'diario' || selectedUse === 'fora') {
        const bi = await api.adminBiNutrition(owner.token);
        if (!current()) return;
        setDiaryIds(new Set(bi.foods.map((row) => row.id)));
      }
      setError(null);
    } catch (failure) {
      if (current()) setError(nutritionFailure(failure, translate));
    } finally {
      if (current()) setReading(false);
    }
  }, [readScope]);
  useEffect(() => {
    readScope.active = true;
    return () => {
      readScope.active = false;
      readScope.generation += 1;
    };
  }, [readScope]);
  useEffect(() => { void load(); }, [load, session, t, uso]);
  useOfficeTrailLabel([t('Nutrição', 'Nutrition'), t('Alimentos', 'Foods')]);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t('Nutrição', 'Nutrition')}
        title={t('Alimentos', 'Foods')}
        description={t(
          'Papel: o membro registra o prato com este alimento. O diário grava porção e macros. Zero continua zero. O operador não abre o diário do membro.',
          'Role: the member logs the plate with this food. The diary stores serving and macros. Zero stays zero. The operator does not open the member diary.',
        )}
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
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card px-4 py-2">
        <FoodCatalogArt />
        <p className="max-w-xl text-sm text-muted">
          {t(
            'A linha mostra o que o prato usa: porção, calorias e macros. Expandir abre o alimento e a proveniência.',
            'The row shows what the plate uses: serving, calories, and macros. Expanding opens the food and the provenance.',
          )}
        </p>
      </div>
      {foods ? (
        <DeskCounts items={[
          { href: '/nutricao/alimentos', label: t(`${foods.length} alimentos`, `${foods.length} foods`) },
          {
            href: '/nutricao/alimentos?lacuna=macros',
            label: t(
              `${foods.filter((food) => foodGap(food)).length} sem porção ou macro`,
              `${foods.filter((food) => foodGap(food)).length} without serving or a macro`,
            ),
          },
          {
            href: '/nutricao/alimentos?lacuna=ig',
            label: t(
              `${foods.filter((food) => food.glycemicIndex === null).length} sem índice glicêmico`,
              `${foods.filter((food) => food.glycemicIndex === null).length} without a glycemic index`,
            ),
          },
        ]} />
      ) : null}
      {lacuna || leitura || uso || params.get('q') || params.get('categoria') ? (
        <p className="text-sm">
          {lacuna || leitura || uso
            ? t('Lista filtrada pelo painel do domínio.', 'List filtered by the domain dashboard.')
            : t('Lista filtrada.', 'Filtered list.')}
          {' '}
          <Link to="/nutricao/alimentos" className="text-primary-text hover:underline">
            {t('Limpar filtro', 'Clear filter')}
          </Link>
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
        <FilterField label={t('Buscar', 'Search')} grow>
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
        <FilterField label={t('Categoria', 'Category')}>
          {(id) => (
            <Select
              id={id}
              className="h-9"
              value={category}
              onChange={(event) => setCategory(event.target.value)}
            >
              <option value="">{t('Todas as categorias', 'All categories')}</option>
              {foodCategories.map((name) => (
                <option key={name} value={name}>{foodLabel(name, t)}</option>
              ))}
            </Select>
          )}
        </FilterField>
        <FilterField label={t('Lacuna', 'Gap')}>
          {(id) => (
            <label className="flex h-9 items-center gap-2 text-sm whitespace-nowrap">
              <input id={id} type="checkbox" checked={onlyGap} onChange={(event) => setOnlyGap(event.target.checked)} />
              {t('Porção ou macro', 'Serving or macro')}
            </label>
          )}
        </FilterField>
        <FilterField label={t('Aposentado', 'Retired')}>
          {(id) => (
            <label className="flex h-9 items-center gap-2 text-sm whitespace-nowrap">
              <input id={id} type="checkbox" checked={onlyRetired} onChange={(event) => setOnlyRetired(event.target.checked)} />
              {t('Só aposentados', 'Retired only')}
            </label>
          )}
        </FilterField>
        <p className="self-end pb-2 text-sm text-muted" data-testid="food-count" aria-live="polite">
          {foods ? t(`${shown.length} de ${foods.length} alimentos`, `${shown.length} of ${foods.length} foods`) : t('Carregando alimentos', 'Loading foods')}
        </p>
      </FilterBar>
      {!foods && reading ? <DeskSkeleton label={t('Carregando alimentos', 'Loading foods')} /> : null}
      {foods && reading ? <LoadBar label={t('Carregando alimentos', 'Loading foods')} /> : null}
      {foods ? <CrudGrid
        caption={t('Catálogo de alimentos', 'Food catalog')}
        columns={[
          {
            key: 'name',
            header: t('Nome', 'Name'),
            className: 'whitespace-nowrap',
            sortValue: (food) => food.namePt || food.nameEn,
            cell: (food) => (
              <span className="flex flex-wrap items-center gap-1">
                <span className="font-medium">{food.namePt || t('Sem nome em português', 'No Portuguese name')}</span>

                {food.flags.map((flag) => <Badge key={flag} variant="warning">{foodLabel(flag, t)}</Badge>)}
                {food.retired ? <Badge variant="secondary">{t('aposentado', 'retired')}</Badge> : null}
              </span>
            ),
          },
          {
            key: 'category',
            header: t('Categoria', 'Category'),
            sortValue: (food) => food.category,
            cell: (food) => foodLabel(food.category, t),
          },
          {
            key: 'serving',
            header: t('Porção', 'Serving'),
            className: 'whitespace-nowrap',
            sortValue: (food) => food.servingSizeGrams,
            cell: (food) => (
              <FoodDatum
                food={food}
                field="servingSizeGrams"
                text={servingText(food, listGap('serving', t))}
                onState={openFact}
              />
            ),
          },
          {
            key: 'calories',
            header: t('Calorias', 'Calories'),
            className: 'whitespace-nowrap',
            sortValue: (food) => food.working.calories,
            cell: (food) => (
              <FoodDatum
                food={food}
                field="calories"
                text={nutrientText(food.working.calories, listGap('calories', t), 'kcal')}
                onState={openFact}
              />
            ),
          },
          {
            key: 'protein',
            header: t('Proteína', 'Protein'),
            className: 'whitespace-nowrap',
            sortValue: (food) => food.working.protein,
            cell: (food) => (
              <FoodDatum
                food={food}
                field="protein"
                text={nutrientText(food.working.protein, listGap('protein', t), 'g')}
                onState={openFact}
              />
            ),
          },
          {
            key: 'carbohydrate',
            header: t('Carboidrato', 'Carbohydrate'),
            className: 'whitespace-nowrap',
            sortValue: (food) => food.working.carbohydrate,
            cell: (food) => (
              <FoodDatum
                food={food}
                field="carbohydrate"
                text={nutrientText(food.working.carbohydrate, listGap('carbohydrate', t), 'g')}
                onState={openFact}
              />
            ),
          },
          {
            key: 'fat',
            header: t('Gordura', 'Fat'),
            className: 'whitespace-nowrap',
            sortValue: (food) => food.working.fat,
            cell: (food) => (
              <FoodDatum
                food={food}
                field="fat"
                text={nutrientText(food.working.fat, listGap('fat', t), 'g')}
                onState={openFact}
              />
            ),
          },
          {
            key: 'fiber',
            header: t('Fibra', 'Fiber'),
            className: 'whitespace-nowrap',
            sortValue: (food) => food.working.fiber,
            cell: (food) => (
              <FoodDatum
                food={food}
                field="fiber"
                text={food.working.fiber === null || food.working.fiber === undefined
                  ? listGap('fiber', t)
                  : measure(food.working.fiber, 'g')}
                onState={openFact}
              />
            ),
          },
          {
            key: 'glycemic',
            header: t('Índice', 'Index'),
            className: 'whitespace-nowrap',
            sortValue: (food) => food.glycemicIndex,
            cell: (food) => (
              <FoodDatum
                food={food}
                field="glycemicIndex"
                text={nutrientText(food.glycemicIndex, listGap('glycemicIndex', t))}
                onState={openFact}
              />
            ),
          },
        ] satisfies Column<FoodView>[]}
        rows={shown}
        rowKey={(food) => food.id}
        rowTestId={(food) => `food-row-${food.id}`}
        expandedKey={expanded}
        onExpandedChange={(key) => {
          setExpanded(key);
        }}
        pageSize={25}
        detail={(food) => (
          <FoodRow
            key={`${food.id}-${food.retired ? 'r' : 'a'}-${food.confirmedFields.filter((field) => field !== 'glycemicIndex').join()}`}
            food={food}
            provenanceOpen={factFoodId === food.id}
            onProvenance={() => {
              openFact(food, defaultFoodFact(food, food.flags));
            }}
            onFact={(field) => openFact(food, field)}
            onChanged={() => { void load(); }}
            onError={setError}
          />
        )}
        empty={{
          title: foods?.length === 0
            ? t('Nenhum alimento no catálogo ainda.', 'No food in the catalog yet.')
            : t('Nenhum alimento com esse nome.', 'No food with that name.'),
        }}
      /> : null}
      {factFood && factKey ? (
        <FoodFactPanel
          food={factFood}
          fact={factKey}
          reload={factReload}
          onFact={(field) => openFact(factFood, field)}
          onChanged={() => { void load(); }}
          onError={setError}
        />
      ) : null}
    </div>
  );
}
