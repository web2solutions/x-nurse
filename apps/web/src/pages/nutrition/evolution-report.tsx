import type { EvolutionView } from '@x-nurse/contracts';
import { formatKg, formatNumber, formatNutrient } from '../../format';
import { nutrientName } from '../../nutrients';
import { formulaLabels, nutritionNotice } from '../nutrition-hooks';
import { dayText } from './amounts';
import { checkInFacts } from './check-in';
import { evolutionCopy, measureNames } from './copy';
import type { LabSeries, Mark } from './evolution-data';
import { adherenceText } from './plan-data';
import { signed } from './evolution-parts';
import { markText } from './evolution-rail';

const date = (day: string) => dayText(day, { dateStyle: 'short' });
const whole = (value: number | null | undefined) => (
  value === null || value === undefined ? '—' : formatNumber(value, 0)
);

function Sheet({ title, head, rows }: {
  title: string; head: readonly string[]; rows: readonly (readonly string[])[];
}) {
  return rows.length === 0 ? null : (
    <section className="mt-6">
      <h2 className="mb-2 text-base font-semibold">{title}</h2>
      <table className="w-full border-collapse text-left text-xs tabular-nums">
        <thead><tr>{head.map((cell) => <th key={cell} scope="col" className="border-b border-foreground py-1 pr-3">{cell}</th>)}</tr></thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.join(' ')} className="break-inside-avoid">
              {row.map((cell, index) => <td key={head[index]} className="border-b border-border py-1 pr-3">{cell}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/** The range on paper (014/FR-029). It exists on the page only for the printer. */
export function EvolutionReport({ view, marks, labs }: {
  view: EvolutionView; marks: readonly Mark[]; labs: readonly LabSeries[];
}) {
  const { summary } = view;
  const { mean, days } = summary.intake;
  const measures = Object.keys(measureNames).filter((key) => (
    view.measurements.some(({ values }) => typeof values[key] === 'number')
  ));
  return (
    <article className="hidden print:block" data-testid="evolution-report">
      <h1 className="text-xl font-semibold">Relatório de evolução nutricional</h1>
      <p className="text-sm">{`${date(summary.from)} a ${date(summary.to)} (${summary.totalDays} dias)`}</p>
      <p className="mt-2 text-xs">{`${nutritionNotice.label}. ${nutritionNotice.notice}`}</p>
      <Sheet
        title="Resumo"
        head={['Indicador', 'Valor']}
        rows={[
          ['Dias registrados', `${days} de ${summary.totalDays}`],
          ['Média por dia', mean === null ? '—' : `${whole(mean.calories)} kcal, ${whole(mean.protein)} g de proteína, ${whole(mean.carbohydrate)} g de carboidrato, ${whole(mean.fat)} g de gordura`],
          ['Dentro da faixa da meta', `${summary.adherence.inside} de ${summary.adherence.compared} dias com meta`],
          ['Refeições comidas como planejado', adherenceText(summary.plan)],
          ['Água', summary.intake.waterMl === null ? '—' : `${whole(summary.intake.waterMl)} ml em média, ${summary.intake.waterDays} dias`],
          ['Peso', summary.weight === null ? '—' : `${formatKg(summary.weight.last.weightKg)} em ${date(summary.weight.last.localDay)} (${signed(summary.weight.changeKg)} kg)`],
          ['Peso-alvo', view.weightGoal === null ? '—' : formatKg(view.weightGoal.weightKg)],
          ['Gasto observado', view.expenditure.kcal === null ? '—' : `${whole(view.expenditure.kcal)} kcal por dia`],
        ]}
      />
      <p className="mt-2 text-xs">{`${evolutionCopy.rangeRule} ${evolutionCopy.gapRule}`}</p>
      <Sheet
        title="Média por semana com registro"
        head={['Semana', 'Dias', 'Energia (kcal)', 'Proteína (g)', 'Carboidrato (g)', 'Gordura (g)', 'Água (ml)']}
        rows={view.weeks.filter((week) => week.days > 0).map((week) => [
          `${date(week.from)} a ${date(week.to)}`, String(week.days), whole(week.mean?.calories),
          whole(week.mean?.protein), whole(week.mean?.carbohydrate), whole(week.mean?.fat),
          whole(week.waterMl),
        ])}
      />
      <Sheet
        title="Peso"
        head={['Dia', 'Peso', 'Média de 7 dias']}
        rows={view.weights.map((one) => [
          date(one.localDay), formatKg(one.weightKg), formatKg(one.mean7),
        ])}
      />
      <Sheet
        title="Medidas"
        head={['Dia', ...measures.map((key) => `${measureNames[key]} (${key.slice(-2).toLowerCase()})`)]}
        rows={measures.length === 0 ? [] : view.measurements.map(({ localDay, values }) => [
          date(localDay),
          ...measures.map((key) => (typeof values[key] === 'number' ? formatNumber(values[key]) : '—')),
        ])}
      />
      <Sheet
        title="Gordura corporal"
        head={['Dia', 'Fórmula', 'Gordura']}
        rows={view.measurements.flatMap(({ localDay, bodyFat }) => bodyFat.map((one) => [
          date(localDay), formulaLabels[one.formula] ?? one.formula, `${formatNumber(one.percent)}%`,
        ]))}
      />
      <Sheet
        title="Vitaminas e minerais, média por dia registrado"
        head={['Nutriente', 'Média', 'Referência', 'Alimentos com o dado']}
        rows={view.nutrients.filter(({ reference }) => reference !== null).map((one) => [
          nutrientName(one.key),
          one.mean === null ? '—' : `${formatNutrient(one.mean)} ${one.unit}`,
          `${formatNutrient(one.reference!.amount)} ${one.unit}`,
          `${one.known} de ${one.foods}`,
        ])}
      />
      <p className="mt-2 text-xs">{evolutionCopy.reference}</p>
      <Sheet
        title="Exames"
        head={['Dia', 'Exame', 'Valor']}
        rows={labs.flatMap((one) => one.values.map(({ day, text }) => [
          date(day), one.analyte, `${text} ${one.unit}`,
        ]))}
      />
      <Sheet
        title="Como foram os dias"
        head={['Dia', 'Respostas', 'Observação']}
        rows={view.checkIns.map((record) => [
          date(record.localDay),
          checkInFacts(record).map(({ name, value }) => `${name}: ${value}`).join('; ') || '—',
          record.note || '—',
        ])}
      />
      <Sheet
        title="Marcos"
        head={['Dia', 'Marco']}
        rows={marks.map((mark) => [date(mark.localDay), markText(mark)])}
      />
    </article>
  );
}
