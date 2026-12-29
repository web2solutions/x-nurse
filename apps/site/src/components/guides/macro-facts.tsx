'use client';

import type { FoodMacros } from '@x-nurse/contracts';
import { cn } from '@x-nurse/ui';
import { macroColors } from '@x-nurse/ui/scene-layout';
import type { Macro } from '../../lib/food-reading';
import { useSiteNumber, useSiteSay } from '../site-locale-provider';

const names = [['protein', 'Proteína'], ['carbohydrate', 'Carboidrato'], ['fat', 'Gordura']] as const;

/** The color of a macronutrient, near enough to the text color to be read in both modes. */
const ink = (key: Macro) => `color-mix(in oklab, ${macroColors[key]} 45%, var(--color-foreground))`;

/** The energy and the three macronutrients, in the colors of the plate. */
export function MacroFacts({ macros, small = false }: { macros: FoodMacros; small?: boolean }) {
  const say = useSiteSay();
  const figure = useSiteNumber();
  return (
    <dl className={cn('items-end', small ? 'flex flex-wrap gap-x-4 gap-y-1' : 'grid grid-cols-4 gap-x-2 sm:flex sm:flex-wrap sm:justify-center sm:gap-x-8 sm:gap-y-3')}>
      <div className="flex flex-col-reverse">
        <dt className="text-xs text-muted">kcal</dt>
        <dd className={cn('public-display leading-none', small ? 'text-lg' : 'text-lg sm:text-4xl')} data-macro="calories">{figure(macros.calories, 1)}</dd>
      </div>
      {names.map(([key, label]) => (
        <div key={key} className="flex flex-col-reverse">
          <dt className="text-xs text-muted">{say(label)}</dt>
          <dd className={cn('public-display leading-none', small ? 'text-lg' : 'text-lg sm:text-4xl')} style={{ color: ink(key) }} data-macro={key}>{figure(macros[key], 1)} g</dd>
        </div>
      ))}
    </dl>
  );
}
