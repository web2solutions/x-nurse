'use client';

import { type KeyboardEvent as ReactKeyboardEvent, useId, useRef } from 'react';
import KeyCycle from '../../key-cycle';
import { cn } from '../../cn';

export function Tabs<T extends string>({
  tabs, value, onChange, label,
}: {
  tabs: { id: T; label: string }[];
  value: T;
  onChange: (id: T) => void;
  label: string;
}) {
  const baseId = useId();
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const selected = Math.max(0, tabs.findIndex((tab) => tab.id === value));
  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const next = KeyCycle.move(selected, tabs.length, event.key, 'horizontal');
    if (next === null) {
      return;
    }
    event.preventDefault();
    const tab = tabs[next];
    if (!tab) {
      return;
    }
    onChange(tab.id);
    buttons.current[next]?.focus();
  };
  return (
    <div role="tablist" aria-label={label} onKeyDown={onKeyDown} className="flex gap-1 overflow-x-auto border-b border-border [scrollbar-width:none]">
      {tabs.map((tab, index) => (
        <button
          key={tab.id}
          ref={(node) => { buttons.current[index] = node; }}
          type="button"
          role="tab"
          id={`${baseId}-${tab.id}`}
          aria-selected={value === tab.id}
          tabIndex={value === tab.id ? 0 : -1}
          onClick={() => onChange(tab.id)}
          className={cn(
            '-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition-colors',
            value === tab.id ? 'border-primary text-primary' : 'border-transparent text-muted hover:text-foreground',
          )}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}
