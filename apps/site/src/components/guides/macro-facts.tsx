import type { FoodMacros } from '@x-nurse/contracts';
import { cn } from '@x-nurse/ui';
import { macroColors } from '@x-nurse/ui/scene-layout';
import type { Macro } from '../../lib/food-reading';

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

/** The grams of each macronutrient in 100 g. The bar is that macronutrient's part of the energy. */
export function MacroBars({ macros, shares }: {
  macros: FoodMacros; shares: Record<Macro, number> | null;
}) {
  return (
    <>
      <dl className="mt-4 space-y-2.5">
        {names.map(([key, label]) => (
          <div key={key}>
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <dt>{label}</dt>
              <dd className="flex items-baseline gap-2">
                <span className="font-semibold" style={{ color: macroColors[key] }} data-macro={key}>{figure.format(macros[key])} g</span>
                {shares ? <span className="w-24 text-right text-xs text-muted">{shares[key]}% da energia</span> : null}
              </dd>
            </div>
            {shares ? (
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-border" aria-hidden>
                <span
                  className="block h-full rounded-full"
                  style={{
                    width: `${Math.min(100, shares[key])}%`,
                    backgroundColor: macroColors[key],
                  }}
                />
              </div>
            ) : null}
          </div>
        ))}
      </dl>
      {shares ? <p className="mt-2 text-xs text-muted" data-testid="energy-note">Energia calculada: 4 kcal/g de proteína e carboidrato, 9 kcal/g de gordura.</p> : null}
    </>
  );
}
