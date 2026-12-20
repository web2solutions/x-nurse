import type { ReactNode } from 'react';
import type { GrantedSectionResponse } from '@x-nurse/contracts';
import { Badge, Card } from '@x-nurse/ui';
import { formatDay, formatKg, formatNumber } from '../../format';
import {
  assessmentCopy, macroNames, mealNames, measureNames, noMeal, planCopy, routineCopy,
} from '../nutrition/copy';
import { Nothing } from '../nutrition/evolution-parts';

type Content = GrantedSectionResponse['content'];
type Part<Section extends Content['section']> = Extract<Content, { section: Section }>;

const noData = 'sem dado';

const grams = (value: number | null) => (value === null ? noData : `${formatNumber(value, 0)} g`);
const energy = (value: number | null) => (value === null ? noData : `${formatNumber(value, 0)} kcal`);

/** A sum with an unknown part is unknown: the gap never counts as zero. */
const sum = (values: readonly (number | null)[]): number | null => (
  values.reduce<number | null>((total, value) => (
    total === null || value === null ? null : total + value
  ), 0)
);

function Day({ day, aside, children }: { day: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <Card className="p-4">
      <section aria-label={formatDay(day)} data-testid={`granted-${day}`} className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 className="font-semibold">{formatDay(day)}</h2>
          {aside}
        </div>
        {children}
      </section>
    </Card>
  );
}

function Diary({ days }: Part<'diary'>) {
  const shown = days.filter(({ entries }) => entries.length > 0).reverse();
  if (shown.length === 0) {
    return <Nothing>Nenhum alimento registrado nesta semana.</Nothing>;
  }
  return (
    <div className="space-y-3">
      {shown.map(({ localDay, entries, target }) => {
        const total = (key: 'calories' | 'protein' | 'carbohydrate' | 'fat') => (
          sum(entries.map(({ nutrients }) => nutrients[key]))
        );
        return (
          <Day
            key={localDay}
            day={localDay}
            aside={(
              <p className="text-sm tabular-nums text-muted">
                {`${energy(total('calories'))} · ${target === null ? 'sem meta' : `meta ${energy(target.calories)}`}`}
              </p>
            )}
          >
            <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
              {(['protein', 'carbohydrate', 'fat'] as const).map((macro) => (
                <div key={macro} className="flex gap-1.5">
                  <dt className="text-muted">{macroNames[macro]}</dt>
                  <dd className="tabular-nums">{target === null ? grams(total(macro)) : `${grams(total(macro))} de ${grams(target[macro])}`}</dd>
                </div>
              ))}
            </dl>
            <ul className="divide-y divide-border text-sm">
              {entries.map((entry, index) => (
                // The read has no id for an entry, and the list never changes place.
                <li key={`${index}-${entry.foodName}`} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2">
                  <span className="min-w-0">
                    <span className="block break-words">{entry.foodName ?? 'Alimento sem nome'}</span>
                    <span className="block text-xs text-muted">
                      {[entry.mealSlot === null ? noMeal : mealNames[entry.mealSlot], entry.eatenAt].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                  <span className="tabular-nums text-muted">{`${grams(entry.grams)} · ${energy(entry.nutrients.calories)}`}</span>
                </li>
              ))}
            </ul>
          </Day>
        );
      })}
    </div>
  );
}

function Body({ weights, measurements }: Part<'body'>) {
  if (weights.length === 0 && measurements.length === 0) {
    return <Nothing>Nenhum peso ou medida nos últimos 180 dias.</Nothing>;
  }
  return (
    <div className="grid items-start gap-3 lg:grid-cols-2">
      <Card className="p-4">
        <h2 className="mb-2 font-semibold">Peso</h2>
        {weights.length === 0 ? <p className="text-sm text-muted">Sem registro.</p> : null}
        <ul className="divide-y divide-border text-sm">
          {weights.map(({ localDay, weightKg }) => (
            <li key={localDay} className="flex justify-between gap-4 py-2 tabular-nums">
              <span className="text-muted">{formatDay(localDay)}</span>
              <span>{formatKg(weightKg)}</span>
            </li>
          ))}
        </ul>
      </Card>
      <div className="space-y-3">
        {measurements.map(({ localDay, values, manualBodyFatPercent }) => (
          <Day key={localDay} day={localDay}>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
              {Object.entries(values).flatMap(([field, value]) => (value === null ? [] : [(
                <div key={field} className="contents">
                  <dt className="text-muted">{measureNames[field] ?? field}</dt>
                  <dd className="tabular-nums">{`${formatNumber(value)} ${field.endsWith('Cm') ? 'cm' : 'mm'}`}</dd>
                </div>
              )]))}
              {manualBodyFatPercent === null ? null : (
                <div className="contents">
                  <dt className="text-muted">Gordura corporal informada</dt>
                  <dd className="tabular-nums">{`${formatNumber(manualBodyFatPercent)}%`}</dd>
                </div>
              )}
            </dl>
          </Day>
        ))}
      </div>
    </div>
  );
}

function Plan({ days }: Part<'plan'>) {
  const shown = days.filter(({ meals }) => meals.length > 0);
  if (shown.length === 0) {
    return <Nothing>Nenhuma refeição planejada nesta semana.</Nothing>;
  }
  return (
    <div className="space-y-3">
      {shown.map(({ localDay, meals }) => (
        <Day key={localDay} day={localDay}>
          <ul className="space-y-3 text-sm">
            {meals.map((meal) => (
              <li key={meal.mealSlot} className="space-y-1">
                <p className="flex flex-wrap items-center gap-2 font-medium">
                  {mealNames[meal.mealSlot]}
                  {meal.outcome === null ? null : <Badge variant="secondary">{planCopy.outcomes[meal.outcome]}</Badge>}
                </p>
                <p className="text-muted">{meal.items.map((item) => `${item.foodName}, ${grams(item.grams)}`).join(' · ')}</p>
              </li>
            ))}
          </ul>
        </Day>
      ))}
    </div>
  );
}

function Record({ checkIns }: Part<'record'>) {
  if (checkIns.length === 0) {
    return <Nothing>Nenhum registro de como foi o dia nesta semana.</Nothing>;
  }
  return (
    <div className="space-y-3">
      {checkIns.map((checkIn) => (
        <Day key={checkIn.localDay} day={checkIn.localDay}>
          <dl className="flex flex-wrap gap-x-6 gap-y-1.5 text-sm">
            {(['hunger', 'energy', 'digestion'] as const).map((scale) => {
              const { name, levels } = routineCopy.scales[scale];
              const value = checkIn[scale];
              return (
                <div key={scale} className="flex gap-1.5">
                  <dt className="text-muted">{name}</dt>
                  <dd>{value === null ? noData : levels[value - 1]}</dd>
                </div>
              );
            })}
            <div className="flex gap-1.5">
              <dt className="text-muted">Sono</dt>
              <dd>{checkIn.sleepHours === null ? noData : `${checkIn.sleepHours.toLocaleString('pt-BR')} h`}</dd>
            </div>
          </dl>
          {checkIn.note === '' ? null : <p className="whitespace-pre-wrap break-words text-sm">{checkIn.note}</p>}
        </Day>
      ))}
    </div>
  );
}

function Assessment({ assessment }: Part<'assessment'>) {
  const topics = ['reason', 'history', 'allergies', 'restrictions', 'routine'] as const;
  const answered = topics.filter((topic) => (assessment?.[topic] ?? '') !== '');
  if (assessment === null || answered.length === 0) {
    return <Nothing>A pessoa ainda não preencheu a ficha.</Nothing>;
  }
  return (
    <Card className="space-y-4 p-4">
      {assessment.updatedOn === null ? null : <p className="text-xs text-muted">{`Atualizada em ${formatDay(assessment.updatedOn)}`}</p>}
      {answered.map((topic) => (
        <section key={topic} aria-label={assessmentCopy.record[topic].label}>
          <h2 className="text-sm font-semibold">{assessmentCopy.record[topic].label}</h2>
          <p className="mt-1 whitespace-pre-wrap break-words text-sm">{assessment[topic]}</p>
        </section>
      ))}
    </Card>
  );
}

/** One granted section, only to read. */
export function GrantedContent({ content }: { content: Content }) {
  switch (content.section) {
    case 'diary': return <Diary {...content} />;
    case 'body': return <Body {...content} />;
    case 'plan': return <Plan {...content} />;
    case 'record': return <Record {...content} />;
    default: return <Assessment {...content} />;
  }
}
