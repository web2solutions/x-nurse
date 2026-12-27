import Link from 'next/link';
import { cn } from '@x-nurse/ui';
import type { FoodOption } from '../../lib/food-list';

/** A purpose the visitor can see, with the number of peptides it lists. */
export function PeptidePurpose({ option, chip }: { option: FoodOption; chip: string }) {
  const empty = option.count === 0;
  const body = (
    <>
      <span>{option.label}</span>
      {option.count == null ? null : <span className="text-xs text-muted">{option.count}</span>}
    </>
  );
  if (empty) {
    return <span aria-disabled className={cn(chip, 'border-border opacity-50')}>{body}</span>;
  }
  return (
    <Link
      href={option.href}
      scroll={false}
      aria-current={option.chosen ? 'page' : undefined}
      className={cn(
        chip,
        option.chosen
          ? 'border-[var(--domain)] bg-[color-mix(in_srgb,var(--domain)_18%,transparent)] font-semibold'
          : 'border-border bg-background/60 hover:border-[var(--domain)]',
      )}
    >
      {body}
    </Link>
  );
}
