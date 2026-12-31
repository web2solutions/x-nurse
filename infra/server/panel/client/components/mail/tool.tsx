import type { MouseEvent, ReactNode } from 'react';
import {
  Button, Tooltip, TooltipContent, TooltipTrigger,
} from '../../kit.ts';

/** One drawing that acts, with its name for who points and for who reads. */
export default function Tool({
  name, children, onClick, disabled = false, pressed, onMouseDown,
}: {
  name: string;
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  pressed?: boolean;
  onMouseDown?: (event: MouseEvent) => void;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button type="button" variant="ghost" size="icon-sm" aria-label={name} aria-pressed={pressed} disabled={disabled} onClick={onClick} onMouseDown={onMouseDown}>{children}</Button>
      </TooltipTrigger>
      <TooltipContent>{name}</TooltipContent>
    </Tooltip>
  );
}
