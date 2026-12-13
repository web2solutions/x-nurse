import { useQuery } from '@tanstack/react-query';
import { LineChart } from 'lucide-react';
import { Link } from 'react-router';
import {
  Card, CardContent, CardHeader, CardTitle, EmptyState, PageHeader, buttonVariants,
} from '@x-nurse/ui';
import { api } from '../api';
import { MeasureBars } from '../measure-bars';
import {
  bodyFatRow, formulaLabels, missingLabels, useToken,
} from './nutrition-hooks';

const measureLabels: Record<string, string> = {
  waistCm: 'Cintura',
  neckCm: 'Pescoço',
  hipCm: 'Quadril',
};

/** Weight, measurements, and body fat already stored for this member. Missing inputs stay
 * named; nothing here is filled in as zero. */
export function ProgressPage() {
  const token = useToken();
  const target = useQuery({
    queryKey: ['nutrition-target', token],
    queryFn: () => api.nutritionTarget(token),
  });
  const measurement = useQuery({
    queryKey: ['nutrition-measurement', token],
    queryFn: () => api.nutritionMeasurement(token),
  });
  const bodyFat = useQuery({
    queryKey: ['nutrition-body-fat', token],
    queryFn: () => api.nutritionBodyFat(token),
  });
  const view = target.data;
  const missing = view?.missing ?? [];
  const measures = Object.entries(measurement.data?.values ?? {})
    .flatMap(([key, value]) => {
      const label = measureLabels[key];
      return label && value !== null
        ? [{
          key, label, value, text: `${value} cm`,
        }]
        : [];
    });
  const fats = (bodyFat.data ?? []).map((result) => ({
    key: result.formula,
    label: formulaLabels[result.formula] ?? result.formula,
    value: result.percent,
    text: bodyFatRow(result),
  }));

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        title="Progresso"
        description="Peso, medidas e gordura corporal que já estão registrados. Sem série, o gráfico não aparece."
      />
      {view?.weightKg != null && view.weightDay ? (
        <Card>
          <CardHeader><CardTitle>Peso registrado</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <p data-testid="progress-weight">{`${view.weightKg} kg em ${view.weightDay}`}</p>
            <p className="text-subtle">
              O registro é um peso por dia. A série fica em Treinos › Ajustes.
            </p>
          </CardContent>
        </Card>
      ) : (
        <EmptyState
          icon={<LineChart />}
          title="Nenhum peso registrado"
          description={missing.length > 0
            ? `Ainda falta: ${missing.map((key) => missingLabels[key] ?? key).join(', ')}.`
            : 'Registre o peso do dia para a meta e o progresso usarem o mesmo número.'}
          action={(
            <Link
              to="/treinos/ajustes"
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
            >
              Registrar peso
            </Link>
          )}
        />
      )}
      {measures.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>{`Medidas de ${measurement.data?.localDay ?? ''}`}</CardTitle>
          </CardHeader>
          <CardContent>
            <MeasureBars caption="Circunferências" items={measures} />
          </CardContent>
        </Card>
      ) : null}
      {fats.length > 0 ? (
        <Card>
          <CardHeader><CardTitle>Gordura corporal</CardTitle></CardHeader>
          <CardContent>
            <MeasureBars caption="Percentual por fórmula" items={fats} scale={100} />
          </CardContent>
        </Card>
      ) : (
        <p className="text-sm text-subtle">
          Nenhuma fórmula de gordura corporal tem os dados desta conta.
          {' '}
          <Link to="/nutricao/medidas" className="underline">Medidas</Link>
        </p>
      )}
    </div>
  );
}
