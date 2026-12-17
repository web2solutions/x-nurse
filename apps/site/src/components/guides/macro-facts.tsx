import type { FoodMacros } from '@x-nurse/contracts';
import { cn } from '@x-nurse/ui';
import { macroColors } from '@x-nurse/ui/scene-layout';

const figure = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });

const names = [['protein', 'Proteína'], ['carbohydrate', 'Carboidrato'], ['fat', 'Gordura']] as const;

/** The energy and the three macronutrients, in the colors of the plate. */
export function MacroFacts({ macros, small = false }: { macros: FoodMacros; small?: boolean }) {
  return (
    <dl className={cn('flex flex-wrap items-end', small ? 'gap-x-4 gap-y-1' : 'justify-center gap-x-5 gap-y-3 sm:gap-x-8')}>
      <div className="flex flex-col-reverse">
        <dt className="text-xs text-muted">kcal</dt>
        <dd className={cn('public-display leading-none', small ? 'text-lg' : 'text-2xl sm:text-4xl')} data-macro="calories">{figure.format(macros.calories)}</dd>
      </div>
      {names.map(([key, label]) => (
        <div key={key} className="flex flex-col-reverse">
          <dt className="text-xs text-muted">{label}</dt>
          <dd className={cn('public-display leading-none', small ? 'text-lg' : 'text-2xl sm:text-4xl')} style={{ color: macroColors[key] }} data-macro={key}>{figure.format(macros[key])} g</dd>
        </div>
      ))}
    </dl>
  );
}
