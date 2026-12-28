import { useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { Link } from 'react-router';
import { Button, cn } from '@x-nurse/ui';
import { formatNumber, formatNutrient } from '../../format';
import { nutrientName, nutrientSheet } from '../../nutrients';
import { macros } from './amounts';
import { macroNames, missingNames } from './copy';
import { ShareBar, macroFills } from './dish-numbers';
import { mostOfDay, type GlycemicEstimate, type Meal } from './meal-data';
import { useFoodShelf } from './use-nutrition';
import { say } from '../../say';

const noReference = { amounts: {}, missing: [] };

/** From a hundred up, a decimal says nothing. */
const readable = (value: number) => (value >= 100 ? formatNumber(value, 0) : formatNutrient(value));
const percent = (share: number) => `${formatNumber(share * 100, 0)}%`;
/** Sodium has a limit, not a goal, so its bar never looks like a merit. */
const barOf = (key: string, share: number) => {
  if (key !== 'sodium') return 'bg-success';
  return share > 1 ? 'bg-warning' : 'bg-primary-text';
};
const list = (names: readonly string[]) => names.join(', ');

function Glycemic({ of }: { of: GlycemicEstimate }) {
  const text = {
    little: () => say('Quase sem carboidrato nesta refeição: o índice não se aplica.'),
    unknown: (missing: readonly string[]) => `${say('Sem número: falta o índice ou a fibra de ')}${list(missing)}.`,
    value: (missing: readonly string[], share: number) => `${say('Média dos índices publicados, cobre ')}${percent(share)}${say(' do carboidrato.')}${missing.length === 0 ? '' : `${say(' Sem índice ou fibra: ')}${list(missing)}.`}`,
  };
  return (
    <div data-testid="meal-glycemic">
      <p className="flex items-baseline justify-between gap-3 text-sm">
        <span className="font-medium">{say('Índice glicêmico estimado')}</span>
        <span className="text-lg font-semibold tabular-nums">{of.kind === 'value' ? of.value : '—'}</span>
      </p>
      {of.kind === 'value' ? (
        <div aria-hidden className="mt-1.5">
          <div className="relative h-2 rounded-full bg-input">
            <span className="absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-foreground bg-background transition-[left] motion-reduce:transition-none" style={{ left: `${Math.min(100, of.value)}%` }} />
          </div>
          <p className="mt-1.5 flex justify-between text-xs text-muted">
            <span>0</span>
            <span>{say('glicose = 100')}</span>
          </p>
        </div>
      ) : null}
      <p className="mt-1 text-xs text-muted">
        {of.kind === 'little' ? text.little() : null}
        {of.kind === 'unknown' ? text.unknown(of.missing) : null}
        {of.kind === 'value' ? text.value(of.missing, of.share) : null}
      </p>
    </div>
  );
}

function Amount({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="rounded-xl bg-elevated px-3 py-2">
      <dt className="flex items-center gap-1.5 text-xs text-muted">{label}</dt>
      <dd className="text-lg font-semibold tabular-nums">{children}</dd>
    </div>
  );
}

/** The nutrition of the whole meal; it follows each change of food or grams (029/FR-008). */
export function MealProfile({ meal, className }: { meal: Meal; className?: string }) {
  const { amounts, missing } = useFoodShelf().data?.reference ?? noReference;
  const { fiber } = meal.nutrients;
  const day: Readonly<Record<string, number>> = amounts;
  const groups = nutrientSheet({}, false).slice(0, 2).map(({ title, lines }) => ({
    title: title === say('Vitaminas') ? title : say('Minerais'),
    lines: lines.filter(({ key }) => key !== 'fiber'),
  })).reverse();
  return (
    <section aria-label={say('Perfil nutricional da refeição')} className={cn('space-y-5', className)} data-testid="meal-profile">
      <div className="@container space-y-3">
        <p className="flex items-baseline justify-between gap-3">
          <span className="font-semibold">{say('Refeição completa')}</span>
          <span className="text-2xl font-bold tabular-nums" data-testid="meal-calories">{meal.calories === null ? '—' : `${formatNumber(meal.calories, 0)} kcal`}</span>
        </p>
        <ShareBar dish={meal} className="h-2.5" />
        <dl className="grid grid-cols-2 gap-2 @md:grid-cols-4">
          {macros.map((macro) => (
            <Amount
              key={macro}
              label={(
                <>
                  <span aria-hidden className={cn('size-2 rounded-full', macroFills[macro])} />
                  {macroNames[macro]}
                </>
              )}
            >
              <span data-testid={`meal-${macro}`}>{meal[macro] === null ? say('sem dado') : `${formatNumber(meal[macro])} g`}</span>
            </Amount>
          ))}
          <Amount label={say('Fibra')}>
            <span data-testid="meal-fiber">{fiber === undefined ? say('sem dado') : `${formatNumber(fiber.amount)} g`}</span>
            {fiber === undefined || fiber.known === meal.foods ? null : (
              <span className="block text-xs font-normal text-muted" data-testid="meal-fiber-known">{`${fiber.known} de ${meal.foods}${say(' alimentos com o dado')}`}</span>
            )}
          </Amount>
        </dl>
      </div>
      <Glycemic of={meal.glycemic} />
      <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
        {groups.map(({ title, lines }) => (
          <section key={title} aria-label={title}>
            <h4 className="flex justify-between text-sm font-semibold">
              {title}
              {missing.length === 0 ? <span className="text-xs font-normal text-muted">{say('do seu dia')}</span> : null}
            </h4>
            <ul className="mt-2 space-y-2">
              {lines.map(({ key, label, unit }) => {
                const value = meal.nutrients[key];
                const share = value === undefined || day[key] === undefined
                  ? null : value.amount / day[key];
                return (
                  <li key={key} className="text-xs" data-testid={`meal-nutrient-${key}`}>
                    <div className="flex items-baseline justify-between gap-2">
                      <span>{label}</span>
                      <span className="tabular-nums text-muted">
                        {value === undefined ? say('sem dado') : `${readable(value.amount)} ${unit}`}
                        {share === null ? null : <span className="ml-1.5 inline-block min-w-9 text-right font-semibold text-foreground">{percent(share)}</span>}
                      </span>
                    </div>
                    {share === null ? null : (
                      <span aria-hidden className="mt-1 block h-1.5 overflow-hidden rounded-full bg-input">
                        <span className={cn('block h-full rounded-full transition-[width] motion-reduce:transition-none', barOf(key, share))} style={{ width: `${Math.min(100, share * 100)}%` }} />
                      </span>
                    )}
                    {value === undefined || value.known === meal.foods ? null : (
                      <span className="text-muted">{`${value.known} de ${meal.foods}${say(' alimentos com o dado')}`}</span>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
      {missing.length === 0 ? null : (
        <p className="text-xs text-muted">
          {`${say('Para ver quanto isto cobre do seu dia, falta: ')}${missing.map((key) => missingNames[key] ?? key).join(say(' e '))}. `}
          <Link to="/nutricao/avaliacao" className="font-medium text-primary-text underline-offset-2 hover:underline">{say('Completar ficha')}</Link>
        </p>
      )}
    </section>
  );
}

/** What a dish supplies, short enough for a card (029/FR-008). */
export function DishFacts({ meal }: { meal: Meal }) {
  const { amounts } = useFoodShelf().data?.reference ?? noReference;
  const { glycemic } = meal;
  const index = { little: say('quase sem carbo'), unknown: say('sem dado'), value: '' }[glycemic.kind];
  return (
    <div className="space-y-2.5" data-testid="dish-facts">
      <ShareBar dish={meal} />
      <dl className="grid grid-cols-3 gap-1 text-center">
        {macros.map((macro) => (
          <div key={macro} className="flex flex-col-reverse">
            <dt className="text-[11px] text-muted">{macro === 'carbohydrate' ? say('Carbo') : macroNames[macro]}</dt>
            <dd className="text-sm font-semibold tabular-nums">{meal[macro] === null ? '—' : `${formatNumber(meal[macro], 0)} g`}</dd>
          </div>
        ))}
      </dl>
      <dl className="space-y-1 border-t border-border pt-2 text-xs">
        <div className="flex flex-wrap justify-between gap-x-2">
          <dt className="text-muted">{say('Índice glicêmico')}</dt>
          <dd className="font-medium tabular-nums">{glycemic.kind === 'value' ? glycemic.value : index}</dd>
        </div>
        {mostOfDay(meal, amounts, 2).map(({ key, share }) => (
          <div key={key} className="flex flex-wrap justify-between gap-x-2">
            <dt className="text-muted">{nutrientName(key)}</dt>
            <dd className="font-medium tabular-nums">{`${percent(share)}${say(' do dia')}`}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** The whole profile, one touch away where the page has other things to say first. */
export function ProfileToggle({ meal }: { meal: Meal }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-4">
      <Button variant="ghost" size="sm" className="-ml-3 text-primary-text" aria-expanded={open} data-testid="meal-profile-toggle" onClick={() => setOpen(!open)}>
        <ChevronDown className={cn('transition-transform motion-reduce:transition-none', open && 'rotate-180')} />
        {say('Vitaminas, minerais e índice glicêmico')}
      </Button>
      {open ? <MealProfile meal={meal} /> : null}
    </div>
  );
}
