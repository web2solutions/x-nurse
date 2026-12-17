import { UtensilsCrossed } from 'lucide-react';
import { cn } from '@x-nurse/ui';
import { photoOf } from './amounts';

/** The photograph of the food group, beside a name that already says what the food is. */
export function FoodThumb({ category, className }: {
  category: string | null; className?: string;
}) {
  const photo = photoOf(category);
  const frame = cn('size-10 shrink-0 rounded-lg border border-border object-cover', className);
  return photo === null ? (
    <span className={cn(frame, 'grid place-items-center bg-elevated text-muted')} aria-hidden>
      <UtensilsCrossed className="size-4" />
    </span>
  ) : <img src={photo} alt="" loading="lazy" className={frame} />;
}
