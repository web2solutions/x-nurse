'use client';

import { useState } from 'react';
import { cn } from '@x-nurse/ui';
import Link from './page-link';
import { useSiteSay } from './site-locale-provider';

export type GoalOption = {
  slug: string; name: string; href: string; total: number; strong: number;
};

/** The catalog has many narrow categories; the fullest ones show first, the rest on request. */
const SHOWN_FIRST = 12;

/** H3: pick a goal (category) and see how many sheets match before opening the catalog. */
export function GoalFinder({ goals }: { goals: GoalOption[] }) {
  const say = useSiteSay();

  const [goal, setGoal] = useState<GoalOption | null>(null);
  const [strongOnly, setStrongOnly] = useState(false);
  const [showAll, setShowAll] = useState(false);
  if (!goals.length) return null;
  const ranked = [...goals].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'pt-BR'));
  const shown = showAll ? ranked : ranked.slice(0, SHOWN_FIRST);
  const pool = strongOnly ? goal?.strong : goal?.total;
  const count = pool ?? 0;
  const href = goal ? `${goal.href}?categoria=${goal.slug}${strongOnly ? '&evidencia=A' : ''}` : '';
  return (
    <div className="public-surface p-5 sm:p-7">
      <div role="radiogroup" aria-label={say('Categoria')} className="flex flex-wrap gap-1.5">
        {shown.map((g) => (
          <button key={g.slug} type="button" role="radio" aria-checked={goal?.slug === g.slug} onClick={() => setGoal(g)} className={cn('rounded-full border px-3 py-1.5 text-sm', goal?.slug === g.slug ? 'border-primary/40 bg-primary/10 text-primary' : 'border-border text-muted hover:text-foreground')}>{say(g.name)}</button>
        ))}
      </div>
      {ranked.length > SHOWN_FIRST && !showAll ? (
        <button type="button" onClick={() => setShowAll(true)} className="mt-3 min-h-11 text-sm text-primary hover:underline">
          {`${say('Ver todas as')} ${ranked.length} ${say('categorias')}`}
        </button>
      ) : null}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-border pt-4">
        <label className="flex items-center gap-2 text-sm text-muted">
          <input type="checkbox" checked={strongOnly} onChange={(e) => setStrongOnly(e.target.checked)} className="size-4 accent-[var(--color-primary)]" />
          {say('Só evidência A')}
        </label>
        <p aria-live="polite" className="text-sm">
          {goal ? (
            <>
              <span className="font-mono text-lg text-foreground">{count}</span>
              {' '}
              {count === 1 ? say('ficha') : say('fichas')} {say('em')} {say(goal.name)}
            </>
          ) : <span className="text-muted">{say('Escolha uma categoria para ver as fichas.')}</span>}
        </p>
        {goal && count ? <Link href={href} className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">{say('Ver fichas')}</Link> : null}
      </div>
    </div>
  );
}
