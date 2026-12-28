import { useState } from 'react';
import type { GrantedSectionResponse, NutritionDayView } from '@x-nurse/contracts';
import { Badge, Card } from '@x-nurse/ui';
import { formatDay, formatKg, formatNumber } from '../../format';
import { macros, type Macro } from '../nutrition/amounts';
import { BodyFigure } from '../nutrition/body-figure';
import { type MeasureField } from '../nutrition/assessment-data';
import { CheckInFacts } from '../nutrition/check-in';
import { LineChart, type Series } from '../nutrition/chart';
import { Plate } from '../nutrition/plate';
import {
  assessmentNames, macroNames, mealNames, measureNames, outcomeNames,
} from './copy';
import { say } from '../../say';

type Content = GrantedSectionResponse['content'];
type DiaryDay = Extract<Content, { section: 'diary' }>['days'][number];
type DiaryEntry = DiaryDay['entries'][number];

const sumMacro = (
  entries: readonly DiaryEntry[],
  key: 'calories' | 'protein' | 'carbohydrate' | 'fat',
): number | null => (
  entries.reduce<number | null>((total: number | null, { nutrients }: DiaryEntry) => {
    const value = nutrients[key];
    return total === null || value === null ? null : total + value;
  }, 0)
);

function diaryDayView(localDay: string, today: string, day: DiaryDay): NutritionDayView {
  const consumed = {
    calories: sumMacro(day.entries, 'calories') ?? 0,
    protein: sumMacro(day.entries, 'protein') ?? 0,
    carbohydrate: sumMacro(day.entries, 'carbohydrate') ?? 0,
    fat: sumMacro(day.entries, 'fat') ?? 0,
  };
  return {
    localDay,
    today,
    entries: [],
    consumed,
    target: day.target === null ? null : { ...day.target, effectiveDay: localDay },
    left: null,
    missing: [],
    weight: null,
    nutrients: [],
    water: { totalMl: 0, goalMl: null, lastId: null },
    week: [],
    previous: {},
    plan: [],
    checkIn: null,
  };
}

const grams = (value: number | null) => (value === null ? say('no data') : `${formatNumber(value, 0)} g`);
const energy = (value: number | null) => (value === null ? say('no data') : `${formatNumber(value, 0)} kcal`);

export function GrantedDiaryDay({
  localDay, today, day,
}: {
  localDay: string; today: string; day: DiaryDay;
}) {
  const [chosen, setChosen] = useState<Macro | null>(null);
  const view = diaryDayView(localDay, today, day);
  const total = (key: 'calories' | 'protein' | 'carbohydrate' | 'fat') => sumMacro(day.entries, key);
  return (
    <Card className="space-y-4 p-4" data-testid={`granted-${localDay}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold">{formatDay(localDay)}</h2>
        <p className="text-sm tabular-nums text-muted">
          {`${energy(total('calories'))} · ${day.target === null ? say('no target') : `${say('target')} ${energy(day.target.calories)}`}`}
        </p>
      </div>
      <Plate day={view} chosen={chosen} onChoose={setChosen} />
      <div className="grid gap-2 sm:grid-cols-3">
        {macros.map((macro) => (
          <button
            key={macro}
            type="button"
            data-testid={`nutrition-macro-${macro}`}
            className="rounded-lg border border-border px-3 py-2 text-left text-sm"
            onClick={() => setChosen(macro)}
          >
            <span className="text-muted">{macroNames[macro]}</span>
            <span className="mt-0.5 block tabular-nums font-medium">
              {day.target === null
                ? grams(total(macro))
                : `${grams(total(macro))} / ${grams(day.target[macro])}`}
            </span>
          </button>
        ))}
      </div>
      <ul className="divide-y divide-border text-sm">
        {day.entries.map((entry, index) => (
          <li key={`${index}-${entry.foodName}`} className="flex flex-wrap justify-between gap-2 py-2">
            <span className="min-w-0 break-words">{entry.foodName ?? say('Unnamed food')}</span>
            <span className="tabular-nums text-muted">{`${grams(entry.grams)} · ${energy(entry.nutrients.calories)}`}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function GrantedBody({
  weights, measurements,
}: Extract<Content, { section: 'body' }>) {
  if (weights.length === 0 && measurements.length === 0) {
    return <p className="text-sm text-muted">{say('No weight or measurement in the last 180 days.')}</p>;
  }
  const fields = measurements.flatMap(({ values }) => (
    Object.entries(values)
      .filter(([, value]) => value !== null)
      .map(([key]) => key as MeasureField)
  ));
  const uniqueFields: MeasureField[] = [...new Set(fields)];
  const series: Series[] = weights.length === 0 ? [] : [{
    name: say('Weight'),
    color: '#338ced',
    points: weights.map(({ localDay, weightKg }) => ({ day: localDay, value: weightKg })),
    dots: true,
  }];
  const [chosen, setChosen] = useState(weights[0]?.localDay ?? '');
  const chosenWeight = weights.find(({ localDay }) => localDay === chosen) ?? weights[0];
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2" data-testid="granted-body">
      {series.length === 0 || chosenWeight === undefined ? null : (
        <Card className="p-4" data-testid="granted-weight-chart">
          <p className="mb-2 text-sm font-medium tabular-nums" data-testid="granted-weight">
            {formatKg(chosenWeight.weightKg)}
          </p>
          <LineChart
            label={say('Weight')}
            range={{
              from: series[0]!.points[0]!.day,
              to: series[0]!.points.at(-1)!.day,
            }}
            series={series}
            chosen={chosen}
            onChoose={setChosen}
            format={(value) => formatKg(value)}
          />
        </Card>
      )}
      <div className="space-y-3">
        {uniqueFields.length === 0 ? null : (
          <BodyFigure fields={uniqueFields} active={null} />
        )}
        {measurements.map(({ localDay, values, manualBodyFatPercent }) => (
          <Card key={localDay} className="p-4">
            <h2 className="mb-2 font-semibold">{formatDay(localDay)}</h2>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
              {Object.entries(values).flatMap(([field, value]) => (value === null ? [] : [(
                <div key={field} className="contents">
                  <dt className="text-muted">{measureNames[field] ?? field}</dt>
                  <dd className="tabular-nums">{`${formatNumber(value)} ${field.endsWith(say('Cm')) ? 'cm' : 'mm'}`}</dd>
                </div>
              )]))}
              {manualBodyFatPercent === null ? null : (
                <div className="contents">
                  <dt className="text-muted">{say('Body fat as entered')}</dt>
                  <dd className="tabular-nums">{`${formatNumber(manualBodyFatPercent)}%`}</dd>
                </div>
              )}
            </dl>
          </Card>
        ))}
      </div>
    </div>
  );
}

export function GrantedPlan({ days }: Extract<Content, { section: 'plan' }>) {
  const shown = days.filter(({ meals }) => meals.length > 0);
  if (shown.length === 0) {
    return <p className="text-sm text-muted">{say('No meal planned this week.')}</p>;
  }
  return (
    <div className="space-y-3">
      {shown.map(({ localDay, meals }) => (
        <Card key={localDay} className="space-y-3 p-4">
          <h2 className="font-semibold">{formatDay(localDay)}</h2>
          <ul className="space-y-3 text-sm">
            {meals.map((meal) => (
              <li key={meal.mealSlot} className="rounded-lg border border-border p-3">
                <p className="flex flex-wrap items-center gap-2 font-medium">
                  {mealNames[meal.mealSlot]}
                  {meal.outcome === null ? null : (
                    <Badge variant="secondary">{outcomeNames[meal.outcome]}</Badge>
                  )}
                </p>
                <ul className="mt-2 space-y-1 text-muted">
                  {meal.items.map((item) => (
                    <li key={`${item.foodName}-${item.grams}`}>{`${item.foodName} · ${grams(item.grams)}`}</li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </Card>
      ))}
    </div>
  );
}

export function GrantedRecord({ checkIns }: Extract<Content, { section: 'record' }>) {
  if (checkIns.length === 0) {
    return <p className="text-sm text-muted">{say('No daily check-in this week.')}</p>;
  }
  return (
    <div className="space-y-3">
      {checkIns.map((checkIn) => (
        <Card key={checkIn.localDay} className="p-4" data-testid={`check-in-${checkIn.localDay}`}>
          <h2 className="mb-2 font-semibold">{formatDay(checkIn.localDay)}</h2>
          <CheckInFacts record={checkIn} />
        </Card>
      ))}
    </div>
  );
}

export function GrantedAssessment({
  assessment,
}: Extract<Content, { section: 'assessment' }>) {
  const topics = ['reason', 'history', 'allergies', 'restrictions', 'routine'] as const;
  const answered = topics.filter((topic) => (assessment?.[topic] ?? '') !== '');
  if (assessment === null || answered.length === 0) {
    return <p className="text-sm text-muted">{say('The person has not filled in the assessment yet.')}</p>;
  }
  return (
    <Card className="space-y-4 p-4" data-testid="granted-assessment">
      {answered.map((topic) => (
        <section key={topic} aria-label={assessmentNames[topic]}>
          <h2 className="text-sm font-semibold">{assessmentNames[topic]}</h2>
          <p className="mt-1 whitespace-pre-wrap break-words text-sm">{assessment[topic]}</p>
        </section>
      ))}
    </Card>
  );
}
