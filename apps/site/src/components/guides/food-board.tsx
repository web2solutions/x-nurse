'use client';

import { useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { cn } from '@x-nurse/ui';
import Link from '../page-link';
import { useSiteNumber, useSiteSay } from '../site-locale-provider';
import type { FoodRanking } from '../../lib/food-reading';
import { plateFull, plateProp } from '../../lib/food-scenes';
import { MacroFacts } from './macro-facts';
import { PropStage } from './prop-stage';

/** The leaders of a food list by one published value; the chosen one is on the plate. */
export function FoodBoard({
  rankings, color, compact = false,
}: { rankings: FoodRanking[]; color: string; compact?: boolean }) {
  const say = useSiteSay();
  const figure = useSiteNumber();

  const [tab, setTab] = useState(0);
  const [id, setId] = useState('');
  const ranking = rankings[tab] ?? rankings[0];
  const food = ranking?.foods.find((one) => one.id === id) ?? ranking?.foods[0];
  const plate = useMemo(
    () => (food ? plateProp(food.macros, color, plateFull(food.macros, 20)) : null),
    [food, color],
  );
  if (!ranking || !food || !plate) return null;
  const most = Math.max(...ranking.foods.map(({ macros }) => macros[ranking.key]), 1);
  return (
    <div data-testid="food-board" className="grid items-center gap-6 px-6 pb-8 sm:px-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div>
        <PropStage prop={plate} label={`${say('Prato com 100 g de')} ${food.name} ${say('em 3D')}`} className={compact ? 'h-20' : 'h-64 sm:h-80'} />
        <div aria-live="polite">
          <p className="mb-4 text-center">
            <Link href={food.href} className="public-display inline-flex items-center gap-2 text-2xl leading-tight hover:text-[var(--domain)]">{food.name}<ArrowRight className="size-5 shrink-0 text-[var(--domain)]" aria-hidden /></Link>
            <span className="block text-sm text-muted">{food.category} {say('· 100 g')}</span>
          </p>
          {compact ? null : <MacroFacts macros={food.macros} />}
        </div>
      </div>
      <div>
        <div className="flex flex-wrap gap-2" role="group" aria-label={say('Ordenar o ranking')}>
          {rankings.map(({ key, label }, index) => (
            <button key={key} type="button" aria-pressed={index === tab} onClick={() => { setTab(index); setId(''); }} className={cn('min-h-11 rounded-full border-2 px-4 text-sm font-semibold transition-colors', index === tab ? 'border-[var(--domain)] bg-[var(--domain)] text-background' : 'border-border bg-background/60 hover:border-[var(--domain)]')}>{say(label)}</button>
          ))}
        </div>
        <ol className="mt-4 space-y-1" aria-label={say(ranking.label)}>
          {(compact ? ranking.foods.slice(0, 3) : ranking.foods).map((one, index) => {
            const value = one.macros[ranking.key];
            const active = one.id === food.id;
            return (
              <li key={one.id}>
                <button type="button" aria-pressed={active} onClick={() => setId(one.id)} className={cn('grid min-h-12 w-full grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-x-3 rounded-xl px-3 py-2 text-left transition-colors', active ? 'bg-[color-mix(in_srgb,var(--domain)_16%,transparent)]' : 'hover:bg-background/50')}>
                  <span className="public-display text-lg text-[var(--domain)]">{index + 1}</span>
                  <span className="truncate font-semibold">{one.name}</span>
                  <span className="public-display text-lg">{figure(value, 1)} {ranking.unit}</span>
                  <span className="col-span-2 col-start-2 mt-1 h-1.5 overflow-hidden rounded-full bg-border" aria-hidden><span className="block h-full rounded-full" style={{ width: `${(value / most) * 100}%`, backgroundColor: ranking.color }} /></span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
