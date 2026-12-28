'use client';

import { useUiSay } from '../../ui-locale';

import { useRef } from 'react';
import { cn } from '../../cn';

const field = 'w-full min-w-0 rounded-lg border border-input bg-surface px-3 text-sm placeholder:text-subtle focus-visible:outline-2 focus-visible:outline-primary aria-invalid:border-danger';

/**
 * Long text with bold, italic, and a list. The stored value stays the plain text the API accepts.
 */
export function RichText({
  id, name, value, defaultValue = '', onChange, required, maxLength, rows = 4, disabled, className,
  placeholder, 'data-testid': testId,
}: {
  id?: string;
  name?: string;
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  required?: boolean;
  maxLength?: number;
  rows?: number;
  disabled?: boolean;
  className?: string;
  placeholder?: string;
  'data-testid'?: string;
}) {
  const say = useUiSay();
  const area = useRef<HTMLTextAreaElement>(null);
  const wrap = (before: string, after: string) => {
    const node = area.current;
    if (!node) {
      return;
    }
    const start = node.selectionStart;
    const end = node.selectionEnd;
    const current = node.value;
    const next = `${current.slice(0, start)}${before}${current.slice(start, end)}${after}${current.slice(end)}`;
    const clipped = maxLength === undefined ? next : next.slice(0, maxLength);
    node.value = clipped;
    onChange?.(clipped);
    node.focus();
  };

  return (
    <div className={cn('space-y-1', className)}>
      <div className="flex flex-wrap gap-1">
        <button type="button" className="rounded-md border border-border px-2 py-1 text-xs font-semibold" onClick={() => wrap('**', '**')}>{say("Negrito")}</button>
        <button type="button" className="rounded-md border border-border px-2 py-1 text-xs italic" onClick={() => wrap('_', '_')}>{say("Itálico")}</button>
        <button type="button" className="rounded-md border border-border px-2 py-1 text-xs" onClick={() => wrap('\n- ', '')}>{say("Lista")}</button>
      </div>
      <textarea
        ref={area}
        id={id}
        name={name}
        required={required}
        maxLength={maxLength}
        rows={rows}
        disabled={disabled}
        placeholder={placeholder}
        data-testid={testId}
        defaultValue={value === undefined ? defaultValue : undefined}
        value={value}
        className={cn(field, 'min-h-24 py-2')}
        onChange={(event) => onChange?.(event.target.value)}
      />
    </div>
  );
}
