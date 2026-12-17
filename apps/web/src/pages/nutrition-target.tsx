import { useQuery } from '@tanstack/react-query';
import { Scale } from 'lucide-react';
import { Link } from 'react-router';
import {
  Card, CardContent, CardHeader, CardTitle, EmptyState, PageHeader, buttonVariants,
} from '@x-nurse/ui';
import { api } from '../api';
import { MeasureBars } from '../measure-bars';
import { formatDay, formatKg, formatNumber } from '../format';
import {
  missingLabels, NutritionNav, nutritionNotice, useToken,
} from './nutrition-hooks';

const missingLinks: Record<string, { to: string; label: string; testId: string }> = {
  weight: {
    to: '/treinos/ajustes',
    label: 'Registrar peso em Ajustes de treino, no campo Peso de hoje',
    testId: 'nutrition-missing-weight-link',
  },
  biologicalSex: {
    to: '/perfil#sexo-biologico',
    label: 'Informar sexo biológico no Perfil',
    testId: 'nutrition-missing-sex-link',
  },
  dateOfBirth: {
    to: '/perfil#data-de-nascimento',
    label: 'Informar data de nascimento no Perfil',
    testId: 'nutrition-missing-birth-link',
  },
  height: {
    to: '/perfil#altura',
    label: 'Informar altura no Perfil',
    testId: 'nutrition-missing-height-link',
  },
};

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
          action={missing.length > 0 ? (
            <div className="flex flex-wrap justify-center gap-2">
              {missing.map((key) => {
                const link = missingLinks[key];
                if (!link) {
                  return null;
                }
                return (
                  <Link
                    key={key}
                    to={link.to}
                    data-testid={link.testId}
                    className={buttonVariants({ variant: 'outline', size: 'sm' })}
                  >
                    {link.label}
                  </Link>
                );
              })}
            </div>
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
                {view?.basalRate !== undefined && view.basalRate !== null
                  ? `${formatNumber(view.basalRate)} kcal`
                  : '—'}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Meta do dia</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm" data-testid="nutrition-target-macros">
              <p>{`${formatNumber(macros.dayCalories, 0)} kcal por dia`}</p>
              <p>{`Proteína ${formatNumber(macros.proteinGrams)} g`}</p>
              <p>{`Gordura ${formatNumber(macros.fatGrams)} g`}</p>
              <p>{`Carboidrato ${formatNumber(macros.carbohydrateGrams)} g`}</p>
              <MeasureBars
                caption="Gramas da meta"
                items={[
                  {
                    key: 'protein', label: 'Proteína', value: macros.proteinGrams, text: `${formatNumber(macros.proteinGrams)} g`,
                  },
                  {
                    key: 'fat', label: 'Gordura', value: macros.fatGrams, text: `${formatNumber(macros.fatGrams)} g`,
                  },
                  {
                    key: 'carbohydrate', label: 'Carboidrato', value: macros.carbohydrateGrams, text: `${formatNumber(macros.carbohydrateGrams)} g`,
                  },
                ]}
              />
              {view?.basalRate != null ? (
                <MeasureBars
                  caption="Calorias"
                  items={[
                    {
                      key: 'basal', label: 'Taxa basal', value: view.basalRate, text: `${formatNumber(view.basalRate)} kcal`,
                    },
                    {
                      key: 'day', label: 'Meta do dia', value: macros.dayCalories, text: `${formatNumber(macros.dayCalories, 0)} kcal`,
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
                  {`Peso de ${formatDay(view.weightDay ?? '')}: ${formatKg(view.weightKg ?? 0)}, registrado em ${view.weightSource === 'progress' ? 'Progresso' : 'Treinos'}. O peso do perfil não entra nesta conta.`}
                </p>
              ) : null}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
