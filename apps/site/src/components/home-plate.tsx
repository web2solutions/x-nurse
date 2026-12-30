'use client';

import { useMemo, useState } from 'react';
import { ArrowRight, Check, Plus } from 'lucide-react';
import { cn } from '@x-nurse/ui';
import { DishPlate, arrange } from '@x-nurse/ui/dish';
import { PlateStage, type PlateItem } from '@x-nurse/ui/plate';
import { plateTotal, type PlateFood } from '../lib/food-scenes';
import Link from './page-link';
import { useSiteNumber, useSiteSay } from './site-locale-provider';

/** A food on the home shelf. `source` is the name its drawing is chosen by. */
export type HomeFood = PlateFood & { source: string };

const OPENING = 4;
/** More foods than this cover one another. */
const FULL = 7;
const SERVING = 100;

/** Serve a plate from published foods and read what it adds up to (005/FR-053, AC-053.2). */
export function HomePlate({ foods, total, href }: {
  foods: readonly HomeFood[];
  /** How many foods are published. */
  total: number;
  href: string;
}) {
  const say = useSiteSay();
  const number = useSiteNumber();
  const [ids, setIds] = useState<readonly string[]>(
    () => foods.slice(0, OPENING).map(({ id }) => id),
  );
  const served = useMemo(
    () => ids.flatMap((id) => foods.find((food) => food.id === id) ?? []),
    [foods, ids],
  );
  const dish = useMemo(() => served.map(({ source, category }) => ({
    foodName: source, category, grams: SERVING,
  })), [served]);
  const items = useMemo((): PlateItem[] => arrange(dish, null).map(({
    key, drawing, x, y, size,
  }) => {
    const food = served[Number(key.split('-')[0])]!;
    return {
      key: food.id, name: food.name, shape: drawing, x, y, size,
    };
  }), [dish, served]);
  const sum = plateTotal(served);
  const full = ids.length >= FULL;
  const toggle = (id: string) => setIds((own) => {
    if (own.includes(id)) return own.filter((one) => one !== id);
    return own.length >= FULL ? own : [...own, id];
  });
  return (
    <div className="mt-6 grid grid-cols-[minmax(0,1fr)] items-center gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:gap-12">
      <PlateStage
        items={items}
        label={served.length ? `${say('Prato com')} ${served.map(({ name }) => name).join(', ')}` : say('Prato vazio')}
        poster={<DishPlate foods={dish} portions={null} />}
        className="mx-auto max-w-[24rem]"
      />
      <div className="min-w-0">
        <dl data-testid="home-plate-totals" aria-live="polite" className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
          {([
            ['kcal', sum.calories, ''], ['Proteína', sum.protein, ' g'],
            ['Carboidrato', sum.carbohydrate, ' g'], ['Gordura', sum.fat, ' g'],
          ] as const).map(([name, value, unit]) => (
            <div key={name} className="flex min-w-0 flex-col-reverse">
              <dt className="text-sm text-muted">{say(name)}</dt>
              <dd className="public-display text-3xl tabular-nums text-foreground">{number(value, 0)}{unit}</dd>
            </div>
          ))}
        </dl>
        <ul className="mt-6 flex flex-wrap gap-2" aria-label={say('Alimentos para o prato')}>
          {foods.map(({ id, name }) => {
            const on = ids.includes(id);
            return (
              <li key={id}>
                <button
                  type="button"
                  aria-pressed={on}
                  disabled={!on && full}
                  onClick={() => toggle(id)}
                  className={cn(
                    'inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-semibold disabled:opacity-45',
                    on ? 'border-[var(--act)] bg-[color-mix(in_srgb,var(--act)_16%,transparent)]' : 'border-border bg-card hover:border-[var(--act)]',
                  )}
                >
                  {on ? <Check className="size-4 text-[var(--act)]" aria-hidden /> : <Plus className="size-4 text-muted" aria-hidden />}
                  {name}
                </button>
              </li>
            );
          })}
        </ul>
        <Link href={href} data-domain="food" data-live-section="food" className="mt-6 inline-flex items-center gap-2 font-semibold text-[var(--act)] hover:underline">
          {say('Ver os')}{' '}<span data-live-count="food">{`${number(total)} ${say(total === 1 ? 'alimento' : 'alimentos')}`}</span>
          <ArrowRight className="size-4" aria-hidden />
        </Link>
      </div>
    </div>
  );
}
