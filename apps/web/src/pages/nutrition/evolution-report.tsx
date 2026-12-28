import type { EvolutionView } from '@x-nurse/contracts';
import { formatKg, formatNumber, formatNutrient } from '../../format';
import { nutrientName } from '../../nutrients';
import { formulaLabels } from '../nutrition-hooks';
import { dayText } from './amounts';
import { checkInFacts } from './check-in';
import { evolutionCopy, measureNames, notices } from './copy';
import type { LabSeries, Mark } from './evolution-data';
import { adherenceText } from './plan-data';
import { signed } from './evolution-parts';
import { markText } from './evolution-rail';
import { say } from '../../say';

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
      <h1 className="text-xl font-semibold">{say('Relatório de evolução nutricional')}</h1>
      <p className="text-sm">{`${date(summary.from)} a ${date(summary.to)} (${summary.totalDays}${say(' dias)')}`}</p>
      <p className="mt-2 text-xs">{notices.own}</p>
      <Sheet
        title={say('Resumo')}
        head={[say('Indicador'), say('Valor')]}
        rows={[
          [say('Dias registrados'), `${days} de ${summary.totalDays}`],
          [say('Média por dia'), mean === null ? '—' : `${whole(mean.calories)}${say(' kcal, ')}${whole(mean.protein)}${say(' g de proteína, ')}${whole(mean.carbohydrate)}${say(' g de carboidrato, ')}${whole(mean.fat)}${say(' g de gordura')}`],
          [say('Dentro da faixa da meta'), `${summary.adherence.inside} de ${summary.adherence.compared}${say(' dias com meta')}`],
          [say('Refeições comidas como planejado'), adherenceText(summary.plan)],
          [say('Água'), summary.intake.waterMl === null ? '—' : `${whole(summary.intake.waterMl)}${say(' ml em média, ')}${summary.intake.waterDays} dias`],
          [say('Peso'), summary.weight === null ? '—' : `${formatKg(summary.weight.last.weightKg)} em ${date(summary.weight.last.localDay)} (${signed(summary.weight.changeKg)}${say(' kg)')}`],
          [say('Peso-alvo'), view.weightGoal === null ? '—' : formatKg(view.weightGoal.weightKg)],
          [say('Gasto observado'), view.expenditure.kcal === null ? '—' : `${whole(view.expenditure.kcal)}${say(' kcal por dia')}`],
        ]}
      />
      <p className="mt-2 text-xs">{`${evolutionCopy.rangeRule} ${evolutionCopy.gapRule}`}</p>
      <Sheet
        title={say('Média por semana com registro')}
        head={[say('Semana'), say('Dias'), say('Energia (kcal)'), say('Proteína (g)'), say('Carboidrato (g)'), say('Gordura (g)'), say('Água (ml)')]}
        rows={view.weeks.filter((week) => week.days > 0).map((week) => [
          `${date(week.from)} a ${date(week.to)}`, String(week.days), whole(week.mean?.calories),
          whole(week.mean?.protein), whole(week.mean?.carbohydrate), whole(week.mean?.fat),
          whole(week.waterMl),
        ])}
      />
      <Sheet
        title={say('Peso')}
        head={[say('Dia'), say('Peso'), say('Média de 7 dias')]}
        rows={view.weights.map((one) => [
          date(one.localDay), formatKg(one.weightKg), formatKg(one.mean7),
        ])}
      />
      <Sheet
        title={say('Medidas')}
        head={[say('Dia'), ...measures.map((key) => `${measureNames[key]} (${key.slice(-2).toLowerCase()})`)]}
        rows={measures.length === 0 ? [] : view.measurements.map(({ localDay, values }) => [
          date(localDay),
          ...measures.map((key) => (typeof values[key] === 'number' ? formatNumber(values[key]) : '—')),
        ])}
      />
      <Sheet
        title={say('Gordura corporal')}
        head={[say('Dia'), say('Fórmula'), say('Gordura')]}
        rows={view.measurements.flatMap(({ localDay, bodyFat }) => bodyFat.map((one) => [
          date(localDay), formulaLabels[one.formula] ?? one.formula, `${formatNumber(one.percent)}%`,
        ]))}
      />
      <Sheet
        title={say('Vitaminas e minerais, média por dia registrado')}
        head={[say('Nutriente'), say('Média'), say('Referência'), say('Alimentos com o dado')]}
        rows={view.nutrients.filter(({ reference }) => reference !== null).map((one) => [
          nutrientName(one.key),
          one.mean === null ? '—' : `${formatNutrient(one.mean)} ${one.unit}`,
          `${formatNutrient(one.reference!.amount)} ${one.unit}`,
          `${one.known} de ${one.foods}`,
        ])}
      />
      <p className="mt-2 text-xs">{evolutionCopy.reference}</p>
      <Sheet
        title={say('Exames')}
        head={[say('Dia'), say('Exame'), say('Valor')]}
        rows={labs.flatMap((one) => one.values.map(({ day, text }) => [
          date(day), one.analyte, `${text} ${one.unit}`,
        ]))}
      />
      <Sheet
        title={say('Como foram os dias')}
        head={[say('Dia'), say('Respostas'), say('Observação')]}
        rows={view.checkIns.map((record) => [
          date(record.localDay),
          checkInFacts(record).map(({ name, value }) => `${name}: ${value}`).join('; ') || '—',
          record.note || '—',
        ])}
      />
      <Sheet
        title={say('Marcos')}
        head={[say('Dia'), say('Marco')]}
        rows={marks.map((mark) => [date(mark.localDay), markText(mark)])}
      />
    </article>
  );
}
