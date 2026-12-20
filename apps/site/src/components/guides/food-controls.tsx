'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@x-nurse/ui';

export type FoodChoice = { id: string; label: string; href: string; count?: number };

const pageSize = 6;

/** One searchable control. A long list pages with previous and next, and shows no scrollbar. */
export function FoodChoiceControl({
  label, choices, chosen,
}: {
  label: string;
  choices: FoodChoice[];
  chosen: string;
}) {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const matched = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase('pt-BR');
    if (!needle) return choices;
    return choices.filter((choice) => choice.label.toLocaleLowerCase('pt-BR').includes(needle));
  }, [choices, query]);
  const pages = Math.max(1, Math.ceil(matched.length / pageSize));
  const safePage = Math.min(page, pages - 1);
  const shown = matched.slice(safePage * pageSize, safePage * pageSize + pageSize);
  return (
    <div className="min-w-0" data-food-control={label}>
      <label className="sr-only" htmlFor={`food-${label}`}>{label}</label>
      <input
        id={`food-${label}`}
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setPage(0);
        }}
        placeholder={label}
        className="mb-2 h-10 w-full rounded-lg border border-input bg-surface px-3 text-sm"
      />
      <div className="flex items-center gap-2">
        <button
          type="button"
          className="inline-flex min-h-11 shrink-0 items-center rounded-lg border border-border px-2 text-sm"
          aria-label={`Anterior, ${label}`}
          disabled={safePage === 0}
          onClick={() => setPage((current) => Math.max(0, current - 1))}
        >
          <ChevronLeft className="size-4" aria-hidden />
        </button>
        <ul className="flex min-w-0 flex-1 flex-wrap gap-1.5">
          {shown.map((choice) => (
            <li key={choice.id}>
              <Link
                href={choice.href}
                aria-current={choice.id === chosen ? 'true' : undefined}
                className={cn(
                  'inline-flex min-h-11 items-center gap-2 rounded-full border px-3 text-sm',
                  choice.id === chosen
                    ? 'border-[var(--domain)] bg-[color-mix(in_srgb,var(--domain)_16%,transparent)]'
                    : 'border-border text-muted',
                )}
              >
                <span>{choice.label}</span>
                {choice.count === undefined ? null : <span className="font-mono text-xs">{choice.count}</span>}
              </Link>
            </li>
          ))}
        </ul>
        <button
          type="button"
          className="inline-flex min-h-11 shrink-0 items-center rounded-lg border border-border px-2 text-sm"
          aria-label={`Próximo, ${label}`}
          disabled={safePage >= pages - 1}
          onClick={() => setPage((current) => Math.min(pages - 1, current + 1))}
        >
          <ChevronRight className="size-4" aria-hidden />
        </button>
      </div>
    </div>
  );
}
