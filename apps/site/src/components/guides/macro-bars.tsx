import type { FoodMacros } from '@x-nurse/contracts';
import { macroColors } from '@x-nurse/ui/scene-layout';
import type { Locale } from '@x-nurse/i18n';
import { siteNumber, siteSay } from '../../lib/site-say';
import type { Macro } from '../../lib/food-reading';

const names = [['protein', 'Proteína'], ['carbohydrate', 'Carboidrato'], ['fat', 'Gordura']] as const;

/** The grams of each macronutrient in 100 g. The bar is that macronutrient's part of the energy. */
export function MacroBars({ macros, shares, locale = 'pt' }: {
  macros: FoodMacros; shares: Record<Macro, number> | null; locale?: Locale;
}) {
  return (
    <>
      <dl className="mt-4 space-y-2.5">
        {names.map(([key, label]) => (
          <div key={key}>
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <dt>{siteSay(locale, label)}</dt>
              <dd className="flex items-baseline gap-2">
                <span className="font-semibold" style={{ color: macroColors[key] }} data-macro={key}>{siteNumber(locale, macros[key], 1)} g</span>
                {shares ? <span className="w-24 text-right text-xs text-muted">{shares[key]}{siteSay(locale, '% da energia')}</span> : null}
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
      {shares ? <p className="mt-2 text-xs text-muted" data-testid="energy-note">{siteSay(locale, 'Energia calculada: 4 kcal/g de proteína e carboidrato, 9 kcal/g de gordura.')}</p> : null}
    </>
  );
}
