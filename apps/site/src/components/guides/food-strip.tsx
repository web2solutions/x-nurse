'use client';

import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import Link from '../page-link';
import { useSiteSay } from '../site-locale-provider';

export type FoodStripItem = { id: string; label: string; href: string };

const pageSize = 6;

/** The foods of the current cut, paged with previous and next, and no scrollbar. */
export function FoodStrip({ items }: { items: FoodStripItem[] }) {
  const say = useSiteSay();

  const [page, setPage] = useState(0);
  if (items.length === 0) return null;
  const pages = Math.max(1, Math.ceil(items.length / pageSize));
  const safePage = Math.min(page, pages - 1);
  const shown = items.slice(safePage * pageSize, safePage * pageSize + pageSize);
  return (
    <div className="px-4 pb-3 sm:px-8" data-food-strip="itens">
      <div className="flex items-center gap-2">
        <button
          type="button"
          className={
            'inline-flex min-h-11 shrink-0 items-center rounded-lg border border-border px-2 text-sm'
          }
          aria-label={say('Anterior, itens')}
          disabled={safePage === 0}
          onClick={() => setPage((current) => Math.max(0, current - 1))}
        >
          <ChevronLeft className="size-4" aria-hidden />
        </button>
        <ul className="flex min-w-0 flex-1 flex-wrap gap-1.5">
          {shown.map((item) => (
            <li key={item.id} className="min-w-0">
              <Link
                href={item.href}
                className={
                  'inline-flex min-h-11 max-w-full items-center whitespace-normal break-words rounded-full'
                  + ' border border-border px-3 text-sm text-muted'
                }
              >
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
        <button
          type="button"
          className={
            'inline-flex min-h-11 shrink-0 items-center rounded-lg border border-border px-2 text-sm'
          }
          aria-label={say('Próximo, itens')}
          disabled={safePage >= pages - 1}
          onClick={() => setPage((current) => Math.min(pages - 1, current + 1))}
        >
          <ChevronRight className="size-4" aria-hidden />
        </button>
      </div>
    </div>
  );
}
