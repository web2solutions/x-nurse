import { Badge } from '@x-nurse/ui';
import type { PublicFoodSummary } from '@x-nurse/contracts';
import { dietLabel } from '../lib/food-list';

export function DietMark({ slug }: { slug: string }) {
  const label = dietLabel(slug);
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

export function GlycemicValue({ food }: { food: FoodDistinctions }) {
  if (food.glycemicIndex === null) return null;
  return (
    <p className="mt-2 flex flex-wrap items-center gap-2 text-sm" data-testid="food-glycemic">
      <span>Índice glicêmico {food.glycemicIndex}</span>
      {food.glycemicCommunity ? <Badge variant="outline">Comunidade</Badge> : null}
    </p>
  );
}

export function NamesakeNotice() {
  return (
    <p className="mt-2 border-l-2 border-primary pl-2 text-sm font-medium">
      Mesmo nome, composição diferente
    </p>
  );
}
