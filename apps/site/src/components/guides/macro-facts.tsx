'use client';

import type { FoodMacros } from '@x-nurse/contracts';
import { cn } from '@x-nurse/ui';
import { macroColors } from '@x-nurse/ui/scene-layout';
import { useSiteNumber, useSiteSay } from '../site-locale-provider';

const names = [['protein', 'Proteína'], ['carbohydrate', 'Carboidrato'], ['fat', 'Gordura']] as const;

/** The energy and the three macronutrients, in the colors of the plate. */
export function MacroFacts({ macros, small = false }: { macros: FoodMacros; small?: boolean }) {
  const say = useSiteSay();
  const figure = useSiteNumber();
  return (
    <dl className={cn('flex flex-wrap items-end', small ? 'gap-x-4 gap-y-1' : 'justify-center gap-x-5 gap-y-3 sm:gap-x-8')}>
      <div className="flex flex-col-reverse">
        <dt className="text-xs text-muted">kcal</dt>
        <dd className={cn('public-display leading-none', small ? 'text-lg' : 'text-2xl sm:text-4xl')} data-macro="calories">{figure(macros.calories, 1)}</dd>
      </div>
      {names.map(([key, label]) => (
        <div key={key} className="flex flex-col-reverse">
          <dt className="text-xs text-muted">{say(label)}</dt>
          <dd className={cn('public-display leading-none', small ? 'text-lg' : 'text-2xl sm:text-4xl')} style={{ color: macroColors[key] }} data-macro={key}>{figure(macros[key], 1)} g</dd>
        </div>
      ))}
    </dl>
  );
}
