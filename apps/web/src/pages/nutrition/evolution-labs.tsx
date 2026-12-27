import { Link } from 'react-router';
import type { LabResult } from '@x-nurse/contracts';
import { formatNumber } from '../../format';
import { dayText } from './amounts';
import { DataTable, LineChart, seriesColors } from './chart';
import { evolutionCopy } from './copy';
import { labSeries } from './evolution-data';
import {
  DayTag, Nothing, Section, type PartProps,
} from './evolution-parts';
import { say } from '../../say';

/** Values, units, and days only: no range, risk color, or reading of them (014/FR-025). */
export function LabsPart({
  view, chosen, onChoose, results,
}: PartProps & { results: readonly LabResult[] }) {
  const { from, to } = view.summary;
  const series = labSeries(results, from, to);
  return (
    <Section
      title={say('Exames no tempo')}
      note={evolutionCopy.labs}
      testId="evolution-labs"
      actions={<DayTag day={chosen} />}
    >
      {series.length === 0 ? (
        <Nothing>
          {say('Nenhum resultado neste período.')}
          {' '}
          <Link to="/exames" className="font-medium text-primary-text underline-offset-2 hover:underline">{say('Registrar em Exames')}</Link>
        </Nothing>
      ) : (
        <ul className="grid gap-4 lg:grid-cols-2">
          {series.map((one) => {
            const now = one.values.filter(({ day }) => day <= chosen).at(-1);
            return (
              <li key={one.key} className="space-y-3 rounded-lg border border-border bg-surface p-4" data-testid="lab-series">
                <div className="flex items-baseline justify-between gap-3">
                  <h3 className="min-w-0 truncate text-sm font-medium" title={one.analyte}>{one.analyte}</h3>
                  <p className="text-right text-sm">
                    <span className="font-semibold tabular-nums">{now === undefined ? '—' : `${now.text} ${one.unit}`}</span>
                    <span className="block text-xs text-muted">{now === undefined ? say('sem valor até este dia') : dayText(now.day, { dateStyle: 'short' })}</span>
                  </p>
                </div>
                {one.points.length < 2 ? null : (
                  <LineChart
                    label={one.analyte}
                    range={view.summary}
                    series={[{
                      name: one.analyte, color: seriesColors[0], points: one.points, dots: true,
                    }]}
                    chosen={chosen}
                    onChoose={onChoose}
                    format={(value) => `${formatNumber(value, Number.isInteger(value) ? 0 : 2)} ${one.unit}`}
                    className="h-28"
                  />
                )}
                <DataTable caption={`${one.analyte} (${one.unit})`} head={[say('Dia'), `${say('Valor (')}${one.unit})`]} rows={one.values.map(({ day, text }) => [dayText(day, { dateStyle: 'short' }), text])} />
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}
