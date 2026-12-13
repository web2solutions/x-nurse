import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Button, Card, CardContent, CardHeader, CardTitle, Input, PageHeader,
} from '@x-nurse/ui';
import { api } from '../api';
import { MeasureBars } from '../measure-bars';
import { formatDay, formatNumber } from '../format';
import {
  bodyFatRow, formulaLabels, NutritionNav, nutritionNotice, useToken,
} from './nutrition-hooks';

const fieldLabels = [
  ['waistCm', 'Cintura (cm)'],
  ['neckCm', 'Pescoço (cm)'],
  ['hipCm', 'Quadril (cm)'],
  ['chestMm', 'Peitoral (mm)'],
  ['midaxillaryMm', 'Axilar média (mm)'],
  ['tricepsMm', 'Tríceps (mm)'],
  ['subscapularMm', 'Subescapular (mm)'],
  ['abdomenMm', 'Abdominal (mm)'],
  ['suprailiacMm', 'Supra-ilíaca (mm)'],
  ['thighMm', 'Coxa (mm)'],
] as const;

/** Measurements and body fat (008/FR-009, FR-008): one row per day, empty fields stay
 * empty, and every formula labeled with the lean mass when the weight exists. */
export function NutritionMeasurementsPage() {
  const token = useToken();
  const queryClient = useQueryClient();
  const measurement = useQuery({
    queryKey: ['nutrition-measurement', token],
    queryFn: () => api.nutritionMeasurement(token),
  });
  const bodyFat = useQuery({
    queryKey: ['nutrition-body-fat', token],
    queryFn: () => api.nutritionBodyFat(token),
  });
  // The history (011/AC-007.1) reads the member's own export, the only route that lists
  // past measurement days; the diary part of the payload is ignored.
  const history = useQuery({
    queryKey: ['nutrition-measurement-history', token],
    queryFn: async () => (await api.nutritionExport(token)).measurements
      .slice()
      .sort((a, b) => b.localDay.localeCompare(a.localDay))
      .slice(0, 8),
  });
  const [values, setValues] = useState<Record<string, string>>({});
  const [manual, setManual] = useState('');
  const save = useMutation({
    mutationFn: () => {
      const patch: Record<string, number | null> = {};
      fieldLabels.forEach(([field]) => {
        const raw = values[field];
        if (raw !== undefined && raw !== '') {
          patch[field] = Number(raw);
        }
      });
      return api.saveNutritionMeasurement(token, {
        values: patch,
        manualBodyFatPercent: manual === '' ? null : Number(manual),
      });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['nutrition-measurement', token] });
      await queryClient.invalidateQueries({ queryKey: ['nutrition-body-fat', token] });
    },
  });
  const stored = measurement.data?.values ?? {};
  const results = bodyFat.data ?? [];

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <PageHeader
        title="Medidas e gordura corporal"
        description={`${nutritionNotice.label}. ${nutritionNotice.notice}`}
      />
      <NutritionNav />

      <section aria-label="Medidas do dia" className="space-y-3">
        <Card>
          <CardHeader>
            <CardTitle>Medidas do dia</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 md:grid-cols-3">
            {save.isError ? (
              <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger md:col-span-3">
                Não foi possível salvar as medidas. Tente de novo.
              </p>
            ) : null}
            {fieldLabels.map(([field, label]) => (
              <label key={field} className="block space-y-1">
                <span className="text-xs text-subtle">{label}</span>
                <Input
                  data-testid={`measurement-${field}`}
                  type="number"
                  min="0"
                  step="0.1"
                  value={values[field] ?? String(stored[field] ?? '')}
                  onChange={(event) => setValues({
                    ...values,
                    [field]: event.target.value,
                  })}
                />
              </label>
            ))}
            <label className="block space-y-1">
              <span className="text-xs text-subtle">Gordura manual (%)</span>
              <Input
                data-testid="measurement-manual"
                type="number"
                min="0"
                max="100"
                step="0.1"
                value={manual || String(measurement.data?.manualBodyFatPercent ?? '')}
                onChange={(event) => setManual(event.target.value)}
              />
            </label>
            <Button
              data-testid="measurement-save"
              disabled={save.isPending}
              onClick={() => save.mutate()}
            >
              Salvar medidas
            </Button>
          </CardContent>
        </Card>
      </section>

      <section aria-label="Gordura corporal" className="space-y-3">
        <Card>
          <CardHeader>
            <CardTitle>Gordura corporal</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1 text-sm" data-testid="body-fat-results">
            {results.length === 0 ? (
              <p className="text-subtle">Complete as medidas para ver os resultados.</p>
            ) : (
              <>
                <MeasureBars
                  caption="Percentual por fórmula"
                  scale={100}
                  items={results.map((result) => ({
                    key: result.formula,
                    label: formulaLabels[result.formula] ?? result.formula,
                    value: result.percent,
                    text: bodyFatRow(result),
                  }))}
                />
                {results.map((result) => (
                  <p key={result.formula} data-testid={`body-fat-${result.formula}`}>
                    {`${formulaLabels[result.formula] ?? result.formula}: ${bodyFatRow(result)}`}
                  </p>
                ))}
              </>
            )}
          </CardContent>
        </Card>
      </section>

      <section aria-label="Histórico de medidas" className="space-y-3">
        <Card>
          <CardHeader>
            <CardTitle>Histórico de medidas</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm" data-testid="measurement-history">
            {(history.data ?? []).length === 0 ? (
              <p className="text-subtle">Nenhuma medida registrada ainda. Os dias salvos aparecem aqui.</p>
            ) : (history.data ?? []).map((row) => (
              <div
                key={row.localDay}
                data-testid={`measurement-history-${row.localDay}`}
                className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-border px-3 py-2"
              >
                <span className="font-medium tabular-nums">{formatDay(row.localDay)}</span>
                <span className="text-subtle">
                  {[
                    row.values.waistCm != null ? `Cintura ${formatNumber(row.values.waistCm)} cm` : null,
                    row.values.hipCm != null ? `Quadril ${formatNumber(row.values.hipCm)} cm` : null,
                    row.values.neckCm != null ? `Pescoço ${formatNumber(row.values.neckCm)} cm` : null,
                    row.manualBodyFatPercent != null
                      ? `Gordura ${formatNumber(row.manualBodyFatPercent)}%`
                      : null,
                  ].filter(Boolean).join(' · ')}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
