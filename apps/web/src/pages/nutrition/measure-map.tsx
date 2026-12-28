import { useState } from 'react';
import type { EvolutionView } from '@x-nurse/contracts';
import { cn } from '@x-nurse/ui';
import { formatNumber } from '../../format';
import type { MeasureField } from './assessment-data';
import { BodyFigure } from './body-figure';
import { LineChart, seriesColors } from './chart';
import { measureNames } from './copy';
import { readingAt, shortDay, type Reading } from './evolution-data';
import { signed, type PartProps } from './evolution-parts';
import { say } from '../../say';

const unitOf = (field: MeasureField) => (field.endsWith('Cm') ? 'cm' : 'mm');

const pointsOf = (view: EvolutionView, field: MeasureField) => (
  view.measurements.flatMap(({ localDay, values }) => {
    const value = values[field];
    return typeof value === 'number' ? [{ day: localDay, value }] : [];
  })
);

function changeOf(reading: Reading | null, unit: string): string {
  if (reading === null) {
    return say('sem medida até este dia');
  }
  return reading.before === null
    ? say('primeira medida do período')
    : `${signed(reading.now.value - reading.before.value)} ${unit} ${say('desde')} ${shortDay(reading.before.day)}`;
}

/** One measurement at a time, chosen on the body or in the list beside it (029/FR-053). */
export function MeasureMap({
  view, chosen, onChoose, fields,
}: PartProps & { fields: readonly MeasureField[] }) {
  const [picked, setPicked] = useState<MeasureField | null>(null);
  const field = picked !== null && fields.includes(picked) ? picked : fields[0]!;
  const unit = unitOf(field);
  const points = pointsOf(view, field);
  const reading = readingAt(points, chosen);
  return (
    <div className="grid items-start gap-6 md:grid-cols-[auto_minmax(0,1fr)]">
      <BodyFigure fields={fields} active={field} onPick={setPicked} />
      <div className="min-w-0 space-y-5">
        <p aria-live="polite" data-testid="measure-chosen">
          <span className="block text-sm text-muted">{measureNames[field]}</span>
          <span className="block text-3xl font-semibold tabular-nums">
            {reading === null ? '—' : `${formatNumber(reading.now.value)} ${unit}`}
          </span>
          <span className="block text-sm tabular-nums text-muted">{changeOf(reading, unit)}</span>
        </p>
        <LineChart
          label={measureNames[field]!}
          range={view.summary}
          series={[{
            name: measureNames[field]!, color: seriesColors[0], points, dots: true,
          }]}
          chosen={chosen}
          onChoose={onChoose}
          format={(value) => `${formatNumber(value)} ${unit}`}
          className="h-28"
        />
        <fieldset className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,13rem),1fr))] gap-2">
          <legend className="sr-only">{say('Medida')}</legend>
          {fields.map((one, index) => {
            const now = readingAt(pointsOf(view, one), chosen);
            return (
              <label
                key={one}
                className={cn(
                  'flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm transition-colors has-focus-visible:outline-2 has-focus-visible:outline-focus',
                  one === field ? 'border-primary bg-primary/10' : 'border-border hover:bg-elevated',
                )}
              >
                <input type="radio" className="sr-only" name="measure" value={one} checked={one === field} data-testid={`measure-${one}`} onChange={() => setPicked(one)} />
                <span aria-hidden className={cn('flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold', one === field ? 'bg-accent text-accent-foreground' : 'bg-primary text-primary-foreground')}>{index + 1}</span>
                <span className="min-w-0 flex-1">{measureNames[one]}</span>
                <span className="text-right tabular-nums">
                  <span className="block font-semibold">{now === null ? '—' : `${formatNumber(now.now.value)} ${unitOf(one)}`}</span>
                  {now === null || now.before === null ? null : (
                    <span className="block text-xs text-muted">{signed(now.now.value - now.before.value)}</span>
                  )}
                </span>
              </label>
            );
          })}
        </fieldset>
      </div>
    </div>
  );
}
