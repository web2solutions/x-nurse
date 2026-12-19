'use client';

import { useEffect } from 'react';
import { ApiClient, type Product } from '@x-nurse/contracts';
import { BROWSER_API_URL } from '../lib/browser-api';
import { sectionOf } from '../lib/catalog';
import type { DomainKind } from '../lib/home-domains';

const REFRESH_MS = 60_000;

const api = new ApiClient(BROWSER_API_URL, (input, init) => fetch(input, {
  ...init,
  credentials: 'omit',
}));

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many);

async function readCounts(): Promise<Partial<Record<DomainKind, { count: number; unit: string }>>> {
  const [products, foods, stacks, exercises, programs] = await Promise.all([
    api.publicProducts().catch(() => [] as Product[]),
    api.publicFoods().then((list) => list.length, () => 0),
    api.publicStacks().then((list) => list.length, () => 0),
    api.publicExerciseCatalog().then((list) => list.exercises.length, () => 0),
    api.publicProgramCatalog().then((list) => list.programs.length, () => 0),
  ]);
  const listed = products.filter((product) => sectionOf(product.type));
  const counts: Partial<Record<DomainKind, { count: number; unit: string }>> = {
    food: { count: foods, unit: plural(foods, 'alimento', 'alimentos') },
    exercise: { count: exercises, unit: plural(exercises, 'exercício', 'exercícios') },
    program: { count: programs, unit: plural(programs, 'programa', 'programas') },
    stack: { count: stacks, unit: plural(stacks, 'combinação', 'combinações') },
  };
  (['peptide', 'steroid', 'SARM', 'supplement', 'supply'] as const).forEach((kind) => {
    const count = listed.filter((product) => product.type === kind).length;
    counts[kind] = { count, unit: plural(count, 'ficha', 'fichas') };
  });
  return counts;
}

function paint(counts: Partial<Record<DomainKind, { count: number; unit: string }>>): void {
  Object.entries(counts).forEach(([kind, value]) => {
    if (!value || value.count < 1) {
      return;
    }
    const label = `${value.count.toLocaleString('pt-BR')} ${value.unit}`;
    const nodes = Array.from(document.querySelectorAll(`[data-live-count="${kind}"]`));
    nodes.forEach((_node, index) => {
      const target = nodes[index];
      if (target) {
        target.textContent = label;
      }
    });
  });
}

/** Re-reads public catalog counts after the first paint (005/FR-034). */
export function LiveCounts() {
  useEffect(() => {
    let cancelled = false;
    const refresh = () => {
      readCounts().then((counts) => {
        if (!cancelled) paint(counts);
      }).catch(() => undefined);
    };
    refresh();
    const timer = window.setInterval(refresh, REFRESH_MS);
    window.addEventListener('focus', refresh);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, []);
  return null;
}
