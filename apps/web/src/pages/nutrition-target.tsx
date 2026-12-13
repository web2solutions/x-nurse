import { useQuery } from '@tanstack/react-query';
import { Scale } from 'lucide-react';
import { Link } from 'react-router';
import {
  Card, CardContent, CardHeader, CardTitle, EmptyState, PageHeader, buttonVariants,
} from '@x-nurse/ui';
import { api } from '../api';
import { MeasureBars } from '../measure-bars';
import {
  missingLabels, NutritionNav, nutritionNotice, useToken,
} from './nutrition-hooks';

/** The computed daily target (008/FR-005, FR-007): the basal rate, the macros, and the
 * missing inputs named when the target is absent. */
export function NutritionTargetPage() {
  const token = useToken();
  const target = useQuery({
    queryKey: ['nutrition-target', token],
    queryFn: () => api.nutritionTarget(token),
  });
  const view = target.data;
  const macros = view?.target ?? null;
  const missing = view?.missing ?? [];
  const missingWeight = missing.includes('weight');

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <PageHeader
        title="Meta diária"
        description={`${nutritionNotice.label}. ${nutritionNotice.notice}`}
      />
      <NutritionNav />

      {macros === null ? (
        <EmptyState
          icon={<Scale />}
          title="Meta ainda indisponível"
          description={view === undefined || missing.length === 0
            ? 'Carregando os dados da meta.'
            : `Complete: ${missing.map((key) => missingLabels[key] ?? key).join(', ')}.${
              missingWeight
                ? ' A meta usa o peso registrado por dia, em «Peso de hoje».'
                : ''}`}
          action={missingWeight ? (
            <Link
              to="/treinos/ajustes"
              data-testid="nutrition-missing-weight-link"
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
            >
              Registrar peso em Treinos › Ajustes
            </Link>
          ) : undefined}
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Taxa basal</CardTitle>
            </CardHeader>
            <CardContent>
              <p data-testid="nutrition-basal" className="text-2xl font-semibold">
                {view?.basalRate?.toFixed(1)} kcal
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Meta do dia</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm" data-testid="nutrition-target-macros">
              <p>{`${macros.dayCalories} kcal por dia`}</p>
              <p>{`Proteína ${macros.proteinGrams.toFixed(1)} g`}</p>
              <p>{`Gordura ${macros.fatGrams.toFixed(1)} g`}</p>
              <p>{`Carboidrato ${macros.carbohydrateGrams.toFixed(1)} g`}</p>
              <MeasureBars
                caption="Gramas da meta"
                items={[
                  {
                    key: 'protein', label: 'Proteína', value: macros.proteinGrams, text: `${macros.proteinGrams.toFixed(1)} g`,
                  },
                  {
                    key: 'fat', label: 'Gordura', value: macros.fatGrams, text: `${macros.fatGrams.toFixed(1)} g`,
                  },
                  {
                    key: 'carbohydrate', label: 'Carboidrato', value: macros.carbohydrateGrams, text: `${macros.carbohydrateGrams.toFixed(1)} g`,
                  },
                ]}
              />
              {view?.basalRate != null ? (
                <MeasureBars
                  caption="Calorias"
                  items={[
                    {
                      key: 'basal', label: 'Taxa basal', value: view.basalRate, text: `${view.basalRate.toFixed(1)} kcal`,
                    },
                    {
                      key: 'day', label: 'Meta do dia', value: macros.dayCalories, text: `${macros.dayCalories} kcal`,
                    },
                  ]}
                />
              ) : null}
              {macros.inconsistent && (
                <p className="text-warning" data-testid="nutrition-inconsistent">
                  Os macros passam das calorias do dia; o carboidrato ficou em zero.
                </p>
              )}
              {view?.weightDay ? (
                <p data-testid="nutrition-weight-source">
                  {`Peso de ${view.weightDay}: ${view.weightKg} kg, registrado em Treinos. O peso do perfil não entra nesta conta.`}
                </p>
              ) : null}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
