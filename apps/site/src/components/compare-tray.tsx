'use client';

import Link from 'next/link';
import { useSyncExternalStore } from 'react';
import { GitCompare, X } from 'lucide-react';
import { cn } from '@x-nurse/ui';
import { COMPARE_MAX, compareHref } from '../lib/compare';

type Picked = { slug: string; name: string };

const KEY = 'x-coach:comparar';
const listeners = new Set<() => void>();
const NONE: Picked[] = [];
const cache = new Map<string, { raw: string | null; value: Picked[] }>();

/** The picked items live only in this browser (localStorage); nothing is sent anywhere. */
function read(scope: string): Picked[] {
  const raw = typeof window === 'undefined' ? null : window.localStorage.getItem(`${KEY}:${scope}`);
  const known = cache.get(scope);
  if (!known || raw !== known.raw) {
    let value: Picked[] = [];
    try {
      const parsed: unknown = JSON.parse(raw ?? '[]');
      value = Array.isArray(parsed) ? parsed.filter((item): item is Picked => (
        typeof item?.slug === 'string' && typeof item?.name === 'string')).slice(0, COMPARE_MAX) : [];
    } catch {
      value = [];
    }
    cache.set(scope, { raw, value });
    return value;
  }
  return known.value;
}

function write(scope: string, value: Picked[]) {
  window.localStorage.setItem(`${KEY}:${scope}`, JSON.stringify(value.slice(0, COMPARE_MAX)));
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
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
