'use client';

import { useSyncExternalStore } from 'react';
import { GitCompare, X } from 'lucide-react';
import { cn } from '@x-nurse/ui';
import Link from './page-link';
import { COMPARE_MAX, compareHref } from '../lib/compare';

type Picked = { slug: string; name: string };

const listeners = new Set<() => void>();
const NONE: Picked[] = [];
const memory = new Map<string, Picked[]>();
const keyOf = (scope: string) => `x-coach.compare.${scope}`;

const isReload = () => performance.getEntriesByType('navigation')
  .some((entry) => (entry as PerformanceNavigationTiming).type === 'reload');

/** The items another page of this tab left; nothing when they cannot be read. */
function kept(scope: string): Picked[] {
  try {
    if (isReload()) sessionStorage.removeItem(keyOf(scope));
    const found: unknown = JSON.parse(sessionStorage.getItem(keyOf(scope)) ?? '[]');
    return Array.isArray(found) ? (found as Picked[]).slice(0, COMPARE_MAX) : NONE;
  } catch {
    return NONE;
  }
}

/**
 * The picked items live only in this tab; a reload forgets them (005/AC-024.1). Each page is a
 * document of its own, so the tab carries them from one to the next.
 */
function read(scope: string): Picked[] {
  const known = memory.get(scope);
  if (known) return known;
  const found = kept(scope);
  memory.set(scope, found);
  return found;
}

function write(scope: string, value: Picked[]) {
  const next = value.slice(0, COMPARE_MAX);
  memory.set(scope, next);
  try {
    sessionStorage.setItem(keyOf(scope), JSON.stringify(next));
  } catch {
    // The choice still works on this page.
  }
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

function usePicked(scope: string): Picked[] {
  return useSyncExternalStore(subscribe, () => read(scope), () => NONE);
}

/** A toggle beside a card or table row that adds the item to the comparison (C7). */
export function CompareToggle({
  scope, slug, name, className,
}: {
  scope: string; slug: string; name: string; className?: string;
}) {
  const picked = usePicked(scope);
  const on = picked.some((item) => item.slug === slug);
  const full = !on && picked.length >= COMPARE_MAX;
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={full}
      title={full ? `Até ${COMPARE_MAX} itens` : undefined}
      onClick={() => write(scope, on
        ? picked.filter((item) => item.slug !== slug)
        : [...picked, { slug, name }])}
      className={cn('inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] transition-colors disabled:opacity-50', on ? 'border-primary/40 bg-primary/10 text-primary' : 'border-border bg-background/80 text-muted hover:text-foreground', className)}
    >
      <GitCompare className="size-3" aria-hidden />
      {on ? 'Comparando' : 'Comparar'}
      <span className="sr-only">{name}</span>
    </button>
  );
}

/** The bar that collects picked items and opens the comparison page. */
export function CompareTray({ scope, base }: { scope: string; base: string }) {
  const picked = usePicked(scope);
  if (!picked.length) return null;
  return (
    <aside aria-label="Comparação" className="fixed inset-x-3 bottom-3 z-40 mx-auto flex max-w-3xl flex-wrap items-center gap-2 rounded-2xl border border-border bg-card/95 p-3 shadow-2xl backdrop-blur">
      <p className="text-xs text-muted">Comparar ({picked.length}/{COMPARE_MAX})</p>
      <ul className="flex min-w-0 flex-1 flex-wrap gap-1.5">
        {picked.map((item) => (
          <li key={item.slug}>
            <button type="button" onClick={() => write(scope, picked.filter((p) => p.slug !== item.slug))} className="inline-flex items-center gap-1 rounded-full bg-elevated px-2.5 py-1 text-xs">
              {item.name}
              <X className="size-3" aria-hidden />
              <span className="sr-only">Remover da comparação</span>
            </button>
          </li>
        ))}
      </ul>
      <button type="button" onClick={() => write(scope, [])} className="text-xs text-muted hover:text-foreground">Limpar</button>
      {picked.length >= 2 ? (
        <Link href={compareHref(picked.map((item) => item.slug), base)} className="rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground">Comparar agora</Link>
      ) : <span className="text-xs text-muted">Escolha mais um</span>}
    </aside>
  );
}
