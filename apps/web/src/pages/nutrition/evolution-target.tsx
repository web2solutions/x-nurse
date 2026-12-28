import { useState } from 'react';
import { mealSlots, type EvolutionView, type MealSlot } from '@x-nurse/contracts';
import { cn } from '@x-nurse/ui';
import { formatNumber } from '../../format';
import { say, spokenTree } from '../../say';
import { dayText, shiftDay } from './amounts';
import {
  ColumnChart, DataTable, seriesColors, type Column,
} from './chart';
import {
  evolutionCopy, macroNames, mealNames, noMeal, weekdayNames,
} from './copy';
import { dayStatus, shortDay, type DayStatus } from './evolution-data';
import {
  Choice, DayTag, Nothing, Section, type PartProps,
} from './evolution-parts';

type Metric = 'calories' | 'protein' | 'carbohydrate' | 'fat' | 'water';

const metrics: readonly { id: Metric; label: string; unit: string }[] = spokenTree([
  { id: 'calories', label: 'Energia', unit: 'kcal' },
  { id: 'protein', label: macroNames.protein, unit: 'g' },
  { id: 'carbohydrate', label: macroNames.carbohydrate, unit: 'g' },
  { id: 'fat', label: macroNames.fat, unit: 'g' },
  { id: 'water', label: 'Água', unit: 'ml' },
]);

const mean = (values: readonly number[]): number | null => (
  values.length === 0 ? null : values.reduce((sum, value) => sum + value, 0) / values.length
);

type Day = EvolutionView['days'][number];

const targetOf = (day: Day, metric: Metric): number | null => (
  metric === 'water' ? null : day.target?.[metric] ?? null
);

function Intake({
  view, chosen, onChoose, waterGoal,
}: PartProps & { waterGoal: number | null }) {
  const [metric, setMetric] = useState<Metric>('calories');
  const daily = view.days.length <= 90;
  const [grain, setGrain] = useState<'day' | 'week'>('day');
  const byWeek = !daily || grain === 'week';
  const { label, unit } = metrics.find(({ id }) => id === metric)!;
  const written = (value: number | null) => (value === null ? evolutionCopy.unlogged : `${formatNumber(value, 0)} ${unit}`);
  const spokenValue = (when: string, value: number | null, target: number | null) => (
    `${when}: ${written(value)}${value === null || target === null ? '' : ` ${say('de')} ${formatNumber(target, 0)} ${unit}`}`
  );
  const columns: Column[] = byWeek ? view.weeks.map((week) => {
    const days = view.days.filter(({ localDay }) => localDay >= week.from && localDay <= week.to);
    // The target of a week covers the days that were logged, as its mean does.
    const target = metric === 'water' ? waterGoal : mean(days.flatMap((day) => {
      const one = targetOf(day, metric);
      return day.intake === null || one === null || day.localDay >= view.today ? [] : [one];
    }));
    const value = metric === 'water' ? week.waterMl : week.mean?.[metric] ?? null;
    const when = `${shortDay(week.from)}${say(' a ')}${shortDay(week.to)}`;
    const count = metric === 'water' ? week.waterDays : week.days;
    return {
      key: week.from,
      label: shortDay(week.from),
      value,
      target,
      spoken: `${spokenValue(when, value, target)}${value === null ? '' : `${say(', média de ')}${count} ${count === 1 ? say('dia') : say('dias')}`}`,
      chosen: chosen >= week.from && chosen <= week.to,
    };
  }) : view.days.map((day) => {
    const value = metric === 'water' ? day.waterMl : day.intake?.[metric] ?? null;
    const target = metric === 'water' ? waterGoal : targetOf(day, metric);
    return {
      key: day.localDay,
      label: shortDay(day.localDay),
      value,
      target,
      spoken: spokenValue(dayText(day.localDay, { weekday: 'short', day: 'numeric', month: 'short' }), value, target),
      chosen: day.localDay === chosen,
      onChoose: () => onChoose(day.localDay),
    };
  });
  const current = columns.find((column) => column.chosen);
  return (
    <Section
      title={`${label}${say(' contra a meta')}`}
      note={metric === 'water' ? say('A linha é a sua meta atual de água.') : say('A linha de cada coluna é a meta que valia naquele dia.')}
      testId="evolution-intake"
      actions={daily ? (
        <Choice label={say('Agrupar por')} name="grain" value={grain} onChange={setGrain} options={[{ id: 'day', label: say('Por dia') }, { id: 'week', label: say('Por semana') }]} />
      ) : <span className="text-xs text-muted">{say('Média por semana')}</span>}
    >
      <Choice label={say('O que comparar')} name="metric" value={metric} onChange={setMetric} options={metrics} />
      <p className="sr-only" data-testid="intake-chosen">{current?.spoken ?? say('O dia de hoje entra na semana quando terminar.')}</p>
      <ColumnChart
        columns={columns}
        color={seriesColors[0]}
        format={(value) => formatNumber(value, 0)}
        every={Math.ceil(columns.length / 7)}
      />
      <p className="text-xs text-muted">{evolutionCopy.gapRule}</p>
      <DataTable
        testId="intake-table"
        caption={`${label} ${byWeek ? say('por semana') : say('por dia')}`}
        head={[byWeek ? say('Semana') : say('Dia'), `${label} (${unit})`, say('Meta')]}
        rows={columns.map((column) => [
          column.label,
          column.value === null ? evolutionCopy.unlogged : formatNumber(column.value, 0),
          column.target === null ? '—' : formatNumber(column.target, 0),
        ])}
      />
    </Section>
  );
}

/** Each state has its own shape, so it is not told by color alone (029/FR-052). */
const statusStyle: Record<DayStatus, string> = {
  inside: 'bg-success text-accent-foreground',
  outside: 'border-2 border-warning text-foreground',
  open: 'border-2 border-dashed border-accent text-foreground',
  logged: 'rounded-full bg-input text-foreground',
  gap: 'border border-dotted border-input text-subtle',
};

function Calendar({ view, chosen, onChoose }: PartProps) {
  // Columns are weeks that start on Monday, so the first one may begin with empty cells.
  const weekday = (new Date(`${view.summary.from}${'T00:00:00Z'}`).getUTCDay() + 6) % 7;
  const long = view.days.length > 120;
  const states = (['inside', 'outside', 'open', 'logged', 'gap'] as const).map((status) => ({
    status, count: view.days.filter((day) => dayStatus(day, view.today) === status).length,
  }));
  return (
    <Section title={say('Dias registrados')} note={evolutionCopy.rangeRule} testId="evolution-calendar" actions={<DayTag day={chosen} />}>
      {/* A long range opens at its end, where the latest days are. */}
      <div
        className="overflow-x-auto pb-1"
        aria-hidden
        ref={(box) => { box?.scrollTo({ left: box.scrollWidth }); }}
      >
        <div className={cn('grid w-max grid-flow-col grid-rows-7', long ? 'gap-0.5' : 'gap-1')}>
          {weekdayNames.map((name) => <span key={name} className="pr-2 text-xs leading-none text-subtle self-center">{name}</span>)}
          {Array.from({ length: weekday }, (_unused, index) => (
            <span key={shiftDay(view.summary.from, index - weekday)} />
          ))}
          {view.days.map((day) => (
            <span
              key={day.localDay}
              data-testid={`calendar-${day.localDay}`}
              title={`${dayText(day.localDay, { day: 'numeric', month: 'long' })}: ${evolutionCopy.status[dayStatus(day, view.today)]}`}
              onPointerUp={() => onChoose(day.localDay)}
              className={cn(
                'flex cursor-pointer items-center justify-center tabular-nums',
                long ? 'size-3.5' : 'size-8 text-xs',
                dayStatus(day, view.today) !== 'logged' && (long ? 'rounded-sm' : 'rounded-md'),
                statusStyle[dayStatus(day, view.today)],
                day.localDay === chosen && 'outline-2 outline-foreground outline-offset-1',
              )}
            >
              {long ? null : Number(day.localDay.slice(8))}
            </span>
          ))}
        </div>
      </div>
      <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm" data-testid="calendar-legend">
        {states.map(({ status, count }) => (
          <li key={status} className="flex items-center gap-2" data-testid={`days-${status}`}>
            <span aria-hidden className={cn('size-3.5', status === 'logged' ? '' : 'rounded-sm', statusStyle[status])} />
            <span className="font-semibold tabular-nums">{count}</span>
            <span className="text-muted">{evolutionCopy.status[status]}</span>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Pattern({ view }: { view: EvolutionView }) {
  const order = (slot: MealSlot | null) => (
    slot === null ? mealSlots.length : mealSlots.indexOf(slot)
  );
  const meals = [...view.meals].sort((a, b) => order(a.mealSlot) - order(b.mealSlot));
  const top = Math.max(1, ...view.meals.map(({ calories }) => calories));
  return (
    <Section title={say('Seu padrão')} note={say('Média de energia dos dias registrados.')} testId="evolution-pattern">
      {view.summary.intake.days === 0 ? (
        <Nothing>
          {view.days.some(({ intake }) => intake !== null)
            ? say('O dia de hoje entra no seu padrão amanhã.')
            : say('Registre refeições para ver o padrão da semana.')}
        </Nothing>
      ) : (
        <div className="grid gap-6 md:grid-cols-2">
          <div className="space-y-3">
            <h3 className="text-sm font-medium">{say('Por dia da semana')}</h3>
            <ColumnChart
              color={seriesColors[0]}
              format={(value) => formatNumber(value, 0)}
              columns={view.weekdays.map((one, index) => ({
                key: weekdayNames[index]!,
                label: weekdayNames[index]!,
                value: one.mean?.calories ?? null,
                target: null,
                spoken: one.mean === null
                  ? `${weekdayNames[index]}: ${evolutionCopy.unlogged}`
                  : `${weekdayNames[index]}: ${formatNumber(one.mean.calories, 0)}${say(' kcal, média de ')}${one.days} ${one.days === 1 ? say('dia') : say('dias')}`,
              }))}
            />
            <DataTable
              caption={say('Média por dia da semana')}
              head={[say('Dia'), say('Energia (kcal)'), say('Dias')]}
              rows={view.weekdays.map((one, index) => [weekdayNames[index]!, one.mean === null ? '—' : formatNumber(one.mean.calories, 0), String(one.days)])}
            />
          </div>
          <div className="space-y-3">
            <h3 className="text-sm font-medium">{say('Por refeição')}</h3>
            <ul className="space-y-3">
              {meals.map((meal) => (
                <li key={meal.mealSlot ?? 'none'} className="text-sm">
                  <span className="flex justify-between gap-3">
                    <span>{meal.mealSlot === null ? say(noMeal) : mealNames[meal.mealSlot]}</span>
                    <span className="text-muted tabular-nums">{`${formatNumber(meal.calories, 0)}${say(' kcal em ')}${meal.days} ${meal.days === 1 ? say('dia') : say('dias')}`}</span>
                  </span>
                  <span aria-hidden className="mt-1 block h-2 rounded-r" style={{ width: `${(meal.calories / top) * 100}%`, background: seriesColors[0] }} />
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </Section>
  );
}

export function TargetPart(props: PartProps & { waterGoal: number | null }) {
  const { view, chosen, onChoose } = props;
  return (
    <>
      <Calendar view={view} chosen={chosen} onChoose={onChoose} />
      <Intake {...props} />
      <Pattern view={view} />
    </>
  );
}
