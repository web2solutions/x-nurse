import { Badge } from '@x-nurse/ui';
import type { PublicFoodSummary } from '@x-nurse/contracts';
import type { Locale } from '@x-nurse/i18n';
import { dietLabel } from '../lib/food-list';
import { siteSay } from '../lib/site-say';

export function DietMark({ slug, locale }: { slug: string; locale: Locale }) {
  const label = siteSay(locale, dietLabel(slug));
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-xs">
      <svg viewBox="0 0 16 16" className="size-3.5" aria-hidden>
        <circle cx="8" cy="8" r="6.5" className="fill-primary/15 stroke-primary/50" />
        <path d="M5 8.2c.8 1.4 2 2.1 3 2.1s2.2-.7 3-2.1" className="stroke-primary" fill="none" />
      </svg>
      {label}
    </span>
  );
}

type FoodDistinctions = Pick<PublicFoodSummary, 'glycemicIndex' | 'glycemicCommunity'>;

export function GlycemicValue({ food, locale }: { food: FoodDistinctions; locale: Locale }) {
  if (food.glycemicIndex === null) return null;
  return (
    <p className="mt-2 flex flex-wrap items-center gap-2 text-sm" data-testid="food-glycemic">
      <span>{siteSay(locale, 'Índice glicêmico')} {food.glycemicIndex}</span>
      {food.glycemicCommunity ? <Badge variant="outline">{siteSay(locale, 'Comunidade')}</Badge> : null}
    </p>
  );
}

export function NamesakeNotice({ locale }: { locale: Locale }) {
  return (
    <p className="mt-2 border-l-2 border-primary pl-2 text-sm font-medium">
      {siteSay(locale, 'Mesmo nome, composição diferente')}
    </p>
  );
}
