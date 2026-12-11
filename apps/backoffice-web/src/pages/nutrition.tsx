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
import { useOfficeSession } from '../session';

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
const draftNutrientLabels: Record<(typeof draftNutrients)[number], string> = {
  calories: 'Calorias (kcal)',
  protein: 'Proteína (g)',
  carbohydrate: 'Carboidrato (g)',
  fat: 'Gordura (g)',
};

/** The Portuguese message for a refused estimate, keyed by the domain reason (008/FR-012). */
function refusalMessage(reason: string | undefined): string {
  const messages: Record<string, string> = {
    'not-a-gap': 'Este nutriente já tem valor. Estimativas servem apenas para dados ausentes.',
    negative: 'A estimativa não pode ser negativa.',
    'outside-bounds': 'A estimativa está fora dos limites enviados.',
    'calorie-mismatch': 'A estimativa não passa na checagem de calorias.',
  };
  return messages[reason ?? ''] ?? 'Não foi possível concluir. Tente de novo.';
}

/** The Portuguese message for a refused nutrition admin call. */
function nutritionFailure(failure: unknown): string {
  const code = failure instanceof ApiFailure ? failure.code : 'unexpected';
  if (code === 'refused') {
    return refusalMessage(failure instanceof ApiFailure ? failure.fields[0] : undefined);
  }
  const messages: Record<string, string> = {
    role_denied: 'Seu papel não permite esta ação.',
    session_ended: 'Sua sessão terminou. Entre de novo.',
    validation_failed: 'Revise os campos destacados.',
    not_found: 'Alimento não encontrado.',
  };
  return messages[code] ?? 'Não foi possível concluir. Tente de novo.';
}

/** The provenance state badges of one field (003/FR-031). The imported badge needs the
 * food-level origin evidence: a manual creation never carries it, no matter what the
 * snapshot column holds (XNU-123). */
function fieldBadges(field: ProvenanceView['fields'][number], origin: ProvenanceView['origin']) {
  const badges = [];
  if (field.working !== null) {
    badges.push(<Badge key="working" variant="info">valor de trabalho</Badge>);
  }
  if (origin === 'imported' && field.snapshot !== null) {
    badges.push(<Badge key="snapshot" variant="secondary">importado</Badge>);
  }
  if (field.confirmed) {
    badges.push(<Badge key="confirmed" variant="success">confirmado</Badge>);
  }
  if (field.conflict) {
    badges.push(<Badge key="conflict" variant="warning">em conflito</Badge>);
  }
  if (field.gap) {
    badges.push(<Badge key="gap" variant="danger">sem dado</Badge>);
  }
  return badges;
}

function EstimateRow({
  estimate, foodId, onChanged, onError,
}: {
  estimate: EstimateView;
  foodId: string;
  onChanged: () => void;
  onError: (message: string | null) => void;
}) {
  const { session } = useOfficeSession();
  const accept = async () => {
    try {
      await api.adminAcceptFoodEstimate(session!.token, foodId, estimate.nutrient);
      onError(null);
      onChanged();
    } catch (failure) {
      onError(nutritionFailure(failure));
    }
  };
  return (
    <TR data-testid={`estimate-${estimate.nutrient}`}>
      <TD>{estimate.nutrient}</TD>
      <TD>{estimate.value} (min {estimate.minimum}, max {estimate.maximum})</TD>
      <TD>
        <Badge variant={estimate.state === 'accepted' ? 'success' : 'warning'}>
          {estimate.state === 'accepted' ? 'aceita' : 'pendente'}
        </Badge>
      </TD>
      <TD>
        {estimate.state === 'pending' ? (
          <Button
            size="sm"
            variant="outline"
            data-testid={`estimate-accept-${estimate.nutrient}`}
            onClick={() => { void accept(); }}
          >
            <Check /> Aceitar
          </Button>
        ) : null}
      </TD>
    </TR>
  );
}

function ProvenancePanel({ food, onChanged, onError }: {
  food: FoodView;
  onChanged: () => void;
  onError: (message: string | null) => void;
}) {
  const { session } = useOfficeSession();
  const [provenance, setProvenance] = useState<ProvenanceView | null>(null);
  const [field, setField] = useState('');
  const [chosen, setChosen] = useState<'working' | 'snapshot'>('working');
  const [nutrient, setNutrient] = useState<string>(estimateNutrients[0]);
  const [value, setValue] = useState('');
  const [minimum, setMinimum] = useState('');
  const [maximum, setMaximum] = useState('');
  const [estimateError, setEstimateError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!session) {
      return;
    }
    try {
      setProvenance(await api.adminFoodProvenance(session.token, food.id));
      onError(null);
    } catch (failure) {
      onError(nutritionFailure(failure));
    }
  }, [session, food.id, onError]);
  useEffect(() => { void load(); }, [load]);

  const confirm = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    try {
      await api.adminConfirmFoodField(session!.token, food.id, { field, chosen });
      onError(null);
      await load();
      onChanged();
    } catch (failure) {
      onError(nutritionFailure(failure));
    }
  };

  const submitEstimate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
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
      setEstimateError(nutritionFailure(failure));
    }
  };

  if (!provenance) {
    return <p className="text-sm text-subtle">Carregando proveniência…</p>;
  }
  // XNU-127 (003/FR-031, 008/FR-014): confirmation is explicit, never automatic, and not
  // limited to conflicts — every present, still unconfirmed value is offered, so a manually
  // created food can become publishable. Gap fields (no working value) stay out: FR-012
  // fills a null only by a typed number or an accepted estimate.
  const confirmable = provenance.fields.filter(
    (entry) => entry.working !== null && !entry.confirmed,
  );

  return (
    <div className="space-y-4" data-testid={`provenance-panel-${food.id}`}>
      <div className="flex flex-wrap gap-1" data-testid={`provenance-flags-${food.id}`}>
        {provenance.origin === 'manual' ? (
          <Badge variant="secondary" data-testid={`provenance-origin-manual-${food.id}`}>
            criado manualmente
          </Badge>
        ) : (
          <Badge variant="info" data-testid={`provenance-origin-imported-${food.id}`}>
            importado
          </Badge>
        )}
        {provenance.flags.map((flag) => <Badge key={flag} variant="warning">{flag}</Badge>)}
        {provenance.servingMarkedDefault ? <Badge variant="info">porção padrão marcada</Badge> : null}
      </div>
      <Table>
        <THead>
          <TR><TH>Campo</TH><TH>Valor de trabalho</TH><TH>Importado</TH><TH>Estado</TH></TR>
        </THead>
        <TBody>
          {provenance.fields.map((entry) => (
            <TR key={entry.field} data-testid={`prov-field-${entry.field}`}>
              <TD>{entry.field}</TD>
              <TD>{entry.working ?? '—'}</TD>
              <TD>{entry.snapshot ?? '—'}</TD>
              <TD><div className="flex flex-wrap gap-1">{fieldBadges(entry, provenance.origin)}</div></TD>
            </TR>
          ))}
        </TBody>
      </Table>
      <form onSubmit={confirm} className="grid gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end">
        <Field label="Confirmar campo">
          {(id) => (
            <Select
              id={id}
              data-testid={`confirm-field-${food.id}`}
              value={field}
              onChange={(event) => setField(event.target.value)}
              required
            >
              <option value="">Escolha o campo…</option>
              {confirmable.map((entry) => (
                <option key={entry.field} value={entry.field}>{entry.field}</option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Valor escolhido">
          {(id) => (
            <Select
              id={id}
              data-testid={`confirm-chosen-${food.id}`}
              value={chosen}
              onChange={(event) => setChosen(event.target.value as 'working' | 'snapshot')}
            >
              <option value="working">valor de trabalho</option>
              <option value="snapshot">importado</option>
            </Select>
          )}
        </Field>
        <Button type="submit" variant="outline" data-testid={`confirm-save-${food.id}`} disabled={!field}>
          <Check /> Confirmar
        </Button>
      </form>
      <form
        onSubmit={submitEstimate}
        className="grid gap-3 sm:grid-cols-[1fr_auto_auto_auto_auto] sm:items-end"
      >
        <Field label="Nutriente da estimativa">
          {(id) => (
            <Select
              id={id}
              data-testid={`estimate-nutrient-${food.id}`}
              value={nutrient}
              onChange={(event) => setNutrient(event.target.value)}
            >
              {estimateNutrients.map((key) => <option key={key} value={key}>{key}</option>)}
            </Select>
          )}
        </Field>
        <Field label="Valor">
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
        <Field label="Mínimo aceito">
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
        <Field label="Máximo aceito">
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
        <Button type="submit" variant="secondary" data-testid={`estimate-submit-${food.id}`}>
          <Plus /> Enviar estimativa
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
            <TR><TH>Nutriente</TH><TH>Estimativa</TH><TH>Estado</TH><TH>Ações</TH></TR>
          </THead>
          <TBody>
            {provenance.estimates.map((estimate) => (
              <EstimateRow
                key={estimate.nutrient}
                estimate={estimate}
                foodId={food.id}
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
  const [namePt, setNamePt] = useState(food.namePt ?? '');
  const [nameEn, setNameEn] = useState(food.nameEn ?? '');
  const [open, setOpen] = useState(false);

  const run = async (action: () => Promise<unknown>) => {
    try {
      await action();
      onError(null);
      onChanged();
    } catch (failure) {
      onError(nutritionFailure(failure));
    }
  };

  return (
    <>
      <TR data-testid={`food-row-${food.id}`}>
        <TD>
          <Input
            aria-label="Nome em português"
            data-testid={`food-name-pt-${food.id}`}
            value={namePt}
            onChange={(event) => setNamePt(event.target.value)}
          />
          <Input
            aria-label="Nome em inglês"
            data-testid={`food-name-en-${food.id}`}
            className="mt-1"
            value={nameEn}
            onChange={(event) => setNameEn(event.target.value)}
          />
        </TD>
        <TD className="text-muted">{food.category}</TD>
        <TD>
          <div className="flex flex-wrap gap-1">
            {food.flags.map((flag) => <Badge key={flag} variant="warning">{flag}</Badge>)}
            {food.retired ? <Badge variant="secondary">aposentado</Badge> : <Badge variant="success">ativo</Badge>}
          </div>
        </TD>
        <TD>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              data-testid={`save-food-${food.id}`}
              disabled={food.retired || (!namePt.trim() && !nameEn.trim())}
              onClick={() => void run(() => api.adminEditFood(session!.token, food.id, {
                namePt: namePt.trim() || null,
                nameEn: nameEn.trim() || null,
              }))}
            >
              <Check /> Salvar
            </Button>
            <Button
              size="sm"
              variant="ghost"
              data-testid={`provenance-${food.id}`}
              onClick={() => setOpen((current) => !current)}
            >
              Proveniência
            </Button>
            {food.retired ? null : (
              <Button
                size="sm"
                variant="ghost"
                data-testid={`retire-food-${food.id}`}
                onClick={() => void run(() => api.adminRetireFood(session!.token, food.id))}
              >
                <Archive /> Aposentar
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
  const [namePt, setNamePt] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [category, setCategory] = useState<string>(foodCategories[0]);
  const [servingUnit, setServingUnit] = useState<string>(servingUnits[0]);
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
      setServingSize('');
      setNutrients({});
      onError(null);
      onChanged();
    } catch (failure) {
      onError(nutritionFailure(failure));
    }
  };

  return (
    <Panel
      title="Novo alimento"
      description="O alimento nasce no catálogo com a proveniência do operador."
      testId="create-food"
      actions={(
        <Button type="button" variant="ghost" size="icon" aria-label="Fechar novo alimento" onClick={onClose}>
          <X />
        </Button>
      )}
    >
      <div className="px-5 pb-5">
        <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
          <Field label="Nome em português">
            {(id) => (
              <Input
                id={id}
                data-testid="create-name-pt"
                value={namePt}
                onChange={(event) => setNamePt(event.target.value)}
              />
            )}
          </Field>
          <Field label="Nome em inglês">
            {(id) => (
              <Input
                id={id}
                data-testid="create-name-en"
                value={nameEn}
                onChange={(event) => setNameEn(event.target.value)}
              />
            )}
          </Field>
          <Field label="Categoria">
            {(id) => (
              <Select
                id={id}
                data-testid="create-category"
                value={category}
                onChange={(event) => setCategory(event.target.value)}
              >
                {foodCategories.map((name) => <option key={name} value={name}>{name}</option>)}
              </Select>
            )}
          </Field>
          <Field label="Unidade da porção">
            {(id) => (
              <Select
                id={id}
                data-testid="create-serving-unit"
                value={servingUnit}
                onChange={(event) => setServingUnit(event.target.value)}
              >
                {servingUnits.map((unit) => <option key={unit} value={unit}>{unit}</option>)}
              </Select>
            )}
          </Field>
          <Field label="Gramas da porção">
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
            <Field key={key} label={draftNutrientLabels[key]}>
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
              disabled={!namePt.trim() && !nameEn.trim()}
            >
              <Plus /> Criar alimento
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
      setError(nutritionFailure(failure));
    }
  }, [session]);
  useEffect(() => { void load(); }, [load]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Alimentos"
        description="Catálogo compartilhado: nomes, proveniência, conflitos e estimativas."
        actions={creating ? null : (
          <Button type="button" onClick={() => setCreating(true)}>
            <Plus /> Novo alimento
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
      <FilterBar label="Busca de alimentos">
        <FilterField label="Buscar por nome em português ou inglês" grow>
          {(id) => (
            <span className="relative block">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle" aria-hidden />
              <Input
                id={id}
                type="search"
                className="h-9 pl-9"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="ex.: abacate"
              />
            </span>
          )}
        </FilterField>
        <p className="self-end pb-2 text-sm text-muted" data-testid="food-count" aria-live="polite">
          {foods ? `${shown.length} de ${foods.length} alimentos` : 'Carregando…'}
        </p>
      </FilterBar>
      <Panel title="Catálogo de alimentos">
        <Table>
          <THead>
            <TR><TH>Nomes</TH><TH>Categoria</TH><TH>Estado</TH><TH>Ações</TH></TR>
          </THead>
          <TBody>
            {shown.map((food) => (
              <FoodRow
                key={`${food.id}-${food.retired ? 'r' : 'a'}-${food.confirmedFields.join()}`}
                food={food}
                onChanged={() => { void load(); }}
                onError={setError}
              />
            ))}
          </TBody>
        </Table>
        {foods?.length === 0 ? (
          <p className="px-5 pb-5 text-sm text-subtle">Nenhum alimento no catálogo ainda.</p>
        ) : null}
        {foods && foods.length > 0 && shown.length === 0 ? (
          <p className="px-5 pb-5 text-sm text-subtle">Nenhum alimento com esse nome.</p>
        ) : null}
      </Panel>
    </div>
  );
}
