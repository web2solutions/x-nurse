import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { DietDayView } from '@x-nurse/contracts';
import { cn } from '@x-nurse/ui';
import { formatNumber } from '../../format';
import { diaryStrip, energyStrip, limitStrip } from './diet-text';
import { FoodThumb } from './food-thumb';
import { say } from '../../say';

/** One measure of the day against its goal: the number, the bar, and the same in a sentence. */
function Measure({
  title, amount, goal, unit, good, children,
}: {
  title: string;
  amount: number | null;
  goal: number | null;
  unit: string;
  good: boolean;
  children: ReactNode;
}) {
  return (
    <li className="space-y-2 rounded-2xl border border-border bg-card p-4">
      <p className="text-sm text-muted">{title}</p>
      <p className="tabular-nums">
        <span className="text-2xl font-bold tracking-tight">{amount === null ? '—' : formatNumber(amount, 0)}</span>
        <span className="text-sm text-muted">{goal === null ? ` ${unit}` : ` ${say('de')} ${formatNumber(goal, 0)} ${unit}`}</span>
      </p>
      {amount === null || goal === null || goal <= 0 ? null : (
        <span aria-hidden className="block h-2 overflow-hidden rounded-full bg-elevated">
          <span
            className={cn('block h-full rounded-full', good ? 'bg-success' : 'bg-warning')}
            style={{ width: `${Math.min(100, (amount / goal) * 100)}%` }}
          />
        </span>
      )}
      <div className="text-sm">{children}</div>
    </li>
  );
}

/** The scaled day against the target, the limit of the diet, and today's diary (029/FR-040). */
export function DietStrip({ day }: { day: DietDayView }) {
  const limit = limitStrip(day);
  const measured = day.limit.kind === 'fits' || day.limit.kind === 'over' ? day.limit : null;
  const sodium = day.limit.kind !== 'none' && day.limit.nutrient === 'sodium';
  return (
    <div className="space-y-2" data-testid="diet-day-strip">
      <ul className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <li className="space-y-2 rounded-2xl border border-border bg-card p-4">
          <p className="text-sm text-muted">{say('O que você comeu hoje')}</p>
          {day.leftOut.length === 0 ? null : (
            <span className="flex flex-wrap gap-1" aria-hidden>
              {day.leftOut.slice(0, 4).map(({ name }) => (
                <FoodThumb key={name} name={name} category={null} className="size-9" />
              ))}
            </span>
          )}
          <p className={cn('text-sm', day.leftOut.length > 0 && 'font-medium')} data-testid="diet-diary-left">{diaryStrip(day)}</p>
        </li>
        {day.dishes.length === 0 ? null : (
          <>
            <Measure title={say('Energia do dia')} amount={day.totals.calories} goal={day.target?.calories ?? null} unit="kcal" good={day.energy === 'fits'}>
              <p data-testid="diet-energy-strip">{energyStrip(day)}</p>
              {day.target === null ? <Link className="text-primary-text underline underline-offset-4" to="/nutricao/avaliacao">{say('Definir a meta')}</Link> : null}
            </Measure>
            <Measure title={say('Proteína do dia')} amount={day.totals.protein} goal={day.target?.protein ?? null} unit="g" good={day.proteinShort === null}>
              {day.proteinShort === null
                ? <p>{day.target === null || day.totals.protein === null ? say('Sem meta para comparar.') : say('A proteína chega à meta.')}</p>
                : <p data-testid="diet-protein-short">{`${say('Faltam')} ${formatNumber(day.proteinShort)} ${say('g de proteína.')}`}</p>}
            </Measure>
            {limit === null ? null : (
              <Measure title={sodium ? say('Limite de sódio') : say('Limite de carboidrato')} amount={measured?.amount ?? null} goal={measured?.ceiling ?? null} unit={sodium ? 'mg' : 'g'} good={day.limit.kind === 'fits'}>
                <p data-testid="diet-limit-strip">{limit}</p>
              </Measure>
            )}
          </>
        )}
      </ul>
      <p className="text-sm text-muted">
        {day.kind === 'training' ? say('Hoje vale o dia de treino.') : say('Hoje vale o dia de descanso.')}
        {day.lowEnergyToday ? say(' Hoje é um dia marcado de menor energia.') : null}
        {day.menusInReview ? say(' Os cardápios desta dieta estão em revisão.') : null}
      </p>
    </div>
  );
}
