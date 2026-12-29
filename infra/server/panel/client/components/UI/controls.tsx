import type { ComponentProps } from 'react';
import { cn } from 'cn';
import { Button } from '../../kit.ts';

/** A name in a line of text or in a table that opens its evidence. */
export function TextButton({ className, ...props }: ComponentProps<typeof Button>) {
  return (
    <Button
      variant="link"
      className={cn('h-auto justify-start p-0 text-left whitespace-normal [overflow-wrap:anywhere]', className)}
      {...props}
    />
  );
}

/** A whole row, or a card, that is one choice. */
export function Choice({ className, ...props }: ComponentProps<typeof Button>) {
  return (
    <Button
      variant="outline"
      className={cn(
        'h-auto w-full flex-col items-start gap-1 p-3 text-left font-normal whitespace-normal [overflow-wrap:anywhere]',
        'aria-pressed:border-ring aria-pressed:ring-1 aria-pressed:ring-ring',
        className,
      )}
      {...props}
    />
  );
}
