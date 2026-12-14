import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Apple, Trash2 } from 'lucide-react';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  Field,
  Input,
  PageHeader,
  Select,
} from '@x-nurse/ui';
import { api } from '../api';
import { MeasureBars } from '../measure-bars';
import { formatNumber, formatNutrient } from '../format';
import { relevantNutrients } from '../nutrients';
import { NutritionNav, nutritionNotice, useToken } from './nutrition-hooks';

const units = ['g', 'oz', 'lb', 'scoop', 'unit'] as const;

const unitLabels: Record<(typeof units)[number], string> = {
  g: 'gramas (g)',
  oz: 'onça (oz)',
  lb: 'libra (lb)',
  scoop: 'medida da embalagem (scoop)',
  unit: 'unidade',
};

function summed(
  entries: { nutrients: Record<string, number | null> }[],
  key: string,
): number | null {
  const values = entries
    .map((entry) => entry.nutrients[key])
    .filter((value): value is number => value !== null && value !== undefined);
  if (!values.length) return null;
  return values.reduce((total, value) => total + value, 0);
}

/** The member diary (008/FR-003): search, log, edit grams, delete, and the day totals. */
export function NutritionPage() {
  const token = useToken();
  const queryClient = useQueryClient();
  const [query, setQuery] = useState('');
  const [foodId, setFoodId] = useState('');
  const [quantity, setQuantity] = useState('');
  const [unit, setUnit] = useState<(typeof units)[number]>('g');
  const [editing, setEditing] = useState<Record<string, string>>({});

  const foods = useQuery({
    queryKey: ['nutrition-foods', token, query],
    queryFn: () => api.nutritionFoods(token, query),
    enabled: query.length > 0,
  });
  const diary = useQuery({
    queryKey: ['nutrition-diary', token],
    queryFn: () => api.nutritionDiary(token),
  });
  const invalidate = async () => queryClient.invalidateQueries({ queryKey: ['nutrition-diary', token] });
  const log = useMutation({
    mutationFn: () => api.logDiaryEntry(token, {
      foodId,
      quantity: Number(quantity),
      unit,
    }),
    onSuccess: invalidate,
  });
  const edit = useMutation({
    mutationFn: ({ id, grams }: { id: string; grams: number }) => (
      api.editDiaryEntry(token, id, grams)
    ),
    onSuccess: invalidate,
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.deleteDiaryEntry(token, id),
    onSuccess: invalidate,
  });

  const entries = diary.data ?? [];
  const proteinTotal = summed(entries, 'protein');
  const calorieTotal = summed(entries, 'calories');
  const carbohydrateTotal = summed(entries, 'carbohydrate');
  const fatTotal = summed(entries, 'fat');
  const macroBars = [
    proteinTotal === null ? null : {
      key: 'protein', label: 'Proteína', value: proteinTotal, text: `${formatNumber(proteinTotal)} g`,
    },
    carbohydrateTotal === null ? null : {
      key: 'carbohydrate', label: 'Carboidrato', value: carbohydrateTotal, text: `${formatNumber(carbohydrateTotal)} g`,
    },
    fatTotal === null ? null : {
      key: 'fat', label: 'Gordura', value: fatTotal, text: `${formatNumber(fatTotal)} g`,
    },
  ].filter((item): item is {
    key: string; label: string; value: number; text: string;
  } => item !== null);
  const failed = log.isError || edit.isError || remove.isError;

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <PageHeader
        title="Nutrição"
        description={`${nutritionNotice.label}. ${nutritionNotice.notice}`}
      />
      <NutritionNav />

      <section aria-label="Registrar refeição" className="space-y-3">
        <h2 className="text-lg font-semibold">Registrar refeição</h2>
        {failed ? (
          <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">
            Não foi possível salvar a refeição. Tente de novo.
          </p>
        ) : null}
        <Card>
          <CardContent className="grid gap-3 pt-4 md:grid-cols-4">
            <Field label="Buscar alimento">
              {(id) => (
                <Input
                  id={id}
                  data-testid="nutrition-food-search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              )}
            </Field>
            <Field label="Alimento">
              {(id) => (
                <Select
                  id={id}
                  data-testid="nutrition-food-select"
                  value={foodId}
                  onChange={(event) => setFoodId(event.target.value)}
                >
                  <option value="">Escolha o alimento</option>
                  {(foods.data ?? []).map((food) => (
                    <option key={food.id} value={food.id}>
                      {food.namePt ?? food.nameEn ?? food.id}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Quantidade">
              {(id) => (
                <Input
                  id={id}
                  data-testid="nutrition-quantity"
                  type="number"
                  min="0"
                  value={quantity}
                  onChange={(event) => setQuantity(event.target.value)}
                />
              )}
            </Field>
            <Field label="Unidade">
              {(id) => (
                <Select
                  id={id}
                  data-testid="nutrition-unit"
                  value={unit}
                  onChange={(event) => setUnit(event.target.value as typeof unit)}
                >
                  {units.map((option) => (
                    <option key={option} value={option}>{unitLabels[option]}</option>
                  ))}
                </Select>
              )}
            </Field>
            <Button
              data-testid="nutrition-log"
              disabled={foodId === '' || Number(quantity) <= 0 || log.isPending}
              onClick={() => log.mutate()}
            >
              Registrar
            </Button>
            {query.length > 0 && foods.isPending ? (
              <p role="status" data-testid="nutrition-food-search-loading" className="text-sm text-muted md:col-span-4">
                Buscando alimentos…
              </p>
            ) : null}
            {query.length > 0 && foods.isError ? (
              <div role="alert" data-testid="nutrition-food-search-error" className="flex flex-wrap items-center gap-2 rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger md:col-span-4">
                <p>Não foi possível buscar alimentos. Verifique a conexão e tente de novo.</p>
                <Button size="sm" variant="outline" onClick={() => { void foods.refetch(); }}>
                  Tentar de novo
                </Button>
              </div>
            ) : null}
            {query.length > 0 && !foods.isPending && !foods.isError && foods.data?.length === 0 ? (
              <p data-testid="nutrition-food-search-empty" className="text-sm text-muted md:col-span-4">
                {`Nenhum alimento encontrado para “${query}”. Confira a escrita ou tente outro termo. Novos alimentos entram no catálogo pela equipe.`}
              </p>
            ) : null}
          </CardContent>
        </Card>
      </section>

      <section aria-label="Diário do dia" className="space-y-3">
        <h2 className="text-lg font-semibold">Diário do dia</h2>
        {entries.length === 0 ? (
          <EmptyState
            icon={<Apple />}
            title="Nenhuma refeição registrada"
            description="Busque um alimento acima e registre a primeira refeição do dia."
          />
        ) : (
          <Card>
            <CardHeader>
              <CardTitle data-testid="nutrition-totals">
                {`Proteína ${formatNumber(proteinTotal ?? 0)} g · ${formatNumber(calorieTotal ?? 0, 0)} kcal`}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {macroBars.length > 0 ? <MeasureBars caption="Macros do dia" items={macroBars} /> : null}
              {entries.map((entry) => {
                const relevant = relevantNutrients(entry.nutrients);
                return (
                <div
                  key={entry.id}
                  data-testid={`diary-entry-${entry.id}`}
                  className="flex flex-wrap items-center gap-3 rounded-lg border border-border px-3 py-2 text-sm"
                >
                  <span className="min-w-40 font-medium">{entry.foodName ?? 'Alimento indisponível'}</span>
                  <span className="text-subtle">
                    proteína {formatNumber(entry.nutrients.protein ?? 0)} g ·
                    {' '}{formatNumber(entry.nutrients.calories ?? 0, 0)} kcal
                  </span>
                  {relevant.length > 0 ? (
                    <details
                      className="group text-xs text-subtle"
                      data-testid={`diary-detail-${entry.id}`}
                    >
                      <summary className="cursor-pointer list-none rounded px-1 underline decoration-dotted underline-offset-2 transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden">
                        {`${relevant.length === 1 ? '1 nutriente' : `${relevant.length} nutrientes`}`}
                      </summary>
                      <span className="mt-1 block">
                        {relevant
                          .map((line) => `${line.label} ${formatNutrient(line.value)} ${line.unit}`)
                          .join(' · ')}
                      </span>
                    </details>
                  ) : (
                    <span className="text-xs text-subtle" data-testid={`diary-detail-${entry.id}`}>—</span>
                  )}
                  <label className="flex items-center gap-1 text-xs text-subtle">
                    Gramas
                    <Input
                      data-testid={`diary-grams-${entry.id}`}
                      aria-label={`Gramas de ${entry.foodName ?? 'alimento'}`}
                      className="w-24"
                      type="number"
                      min="0"
                      value={editing[entry.id] ?? String(entry.grams)}
                      onChange={(event) => setEditing({
                        ...editing,
                        [entry.id]: event.target.value,
                      })}
                    />
                  </label>
                  <Button
                    variant="outline"
                    size="sm"
                    data-testid={`diary-save-${entry.id}`}
                    disabled={edit.isPending}
                    onClick={() => edit.mutate({
                      id: entry.id,
                      grams: Number(editing[entry.id] ?? entry.grams),
                    })}
                  >
                    Salvar
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Excluir"
                    data-testid={`diary-delete-${entry.id}`}
                    disabled={remove.isPending}
                    onClick={() => remove.mutate(entry.id)}
                  >
                    <Trash2 />
                  </Button>
                </div>
                );
              })}
            </CardContent>
          </Card>
        )}
      </section>
    </div>
  );
}
