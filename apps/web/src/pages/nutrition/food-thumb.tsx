import { Pill } from 'lucide-react';
import { cn } from '@x-nurse/ui';
import { FoodDrawing } from '@x-nurse/ui/dish';
import { say } from '../../say';

/**
 * The food itself, drawn from its name, beside the text that says it (029/FR-004). A photograph
 * of the whole group showed a cucumber beside an onion.
 */
export function FoodThumb({ name, category, className }: {
  name: string; category: string | null; className?: string;
}) {
  return (
    <span className={cn('grid size-10 shrink-0 place-items-center rounded-lg bg-elevated', className)} aria-hidden>
      {category === say('Suplementos')
        ? <Pill className="size-1/2 text-muted" />
        : <FoodDrawing food={{ foodName: name, category }} className="size-full" />}
    </span>
  );
}
