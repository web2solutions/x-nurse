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

type LiveCount = { count: number; unit: string };

async function readCounts(): Promise<Partial<Record<DomainKind, LiveCount | null>>> {
  const [products, foods, stacks, exercises, programs] = await Promise.all([
    api.publicProducts().then((list) => list, () => null),
    api.publicFoods().then((list) => list.length, () => null),
    api.publicStacks().then((list) => list.length, () => null),
    api.publicExerciseCatalog().then((list) => list.exercises.length, () => null),
    api.publicProgramCatalog().then((list) => list.programs.length, () => null),
  ]);
  const counts: Partial<Record<DomainKind, LiveCount | null>> = {
    food: foods === null ? null : { count: foods, unit: plural(foods, 'alimento', 'alimentos') },
    exercise: exercises === null ? null : { count: exercises, unit: plural(exercises, 'exercício', 'exercícios') },
    program: programs === null ? null : { count: programs, unit: plural(programs, 'programa', 'programas') },
    stack: stacks === null ? null : { count: stacks, unit: plural(stacks, 'combinação', 'combinações') },
  };
  (['peptide', 'steroid', 'SARM', 'supplement', 'supply'] as const).forEach((kind) => {
    if (products === null) {
      counts[kind] = null;
      return;
    }
    const listed = products.filter((product: Product) => sectionOf(product.type));
    const count = listed.filter((product) => product.type === kind).length;
    counts[kind] = { count, unit: plural(count, 'ficha', 'fichas') };
  });
  return counts;
}

function setHostHidden(host: Element | null, hidden: boolean): void {
  if (!host) {
    return;
  }
  if (hidden) {
    host.setAttribute('hidden', '');
    return;
  }
  host.removeAttribute('hidden');
}

function paint(counts: Partial<Record<DomainKind, LiveCount | null>>): void {
  Object.entries(counts).forEach(([kind, value]) => {
    if (!value) {
      return;
    }
    const nodes = Array.from(document.querySelectorAll(`[data-live-count="${kind}"]`));
    nodes.forEach((_node, index) => {
      const target = nodes[index];
      if (!target) {
        return;
      }
      const host = target.closest('[data-live-section]');
      const label = `${value.count.toLocaleString('pt-BR')} ${value.unit}`;
      if (value.count < 1) {
        target.textContent = '';
        setHostHidden(host, true);
        return;
      }
      setHostHidden(host, false);
      target.textContent = label;
      if (host?.hasAttribute('aria-label')) {
        const name = host.getAttribute('aria-label')?.split(':')[0] ?? '';
        host.setAttribute('aria-label', `${name}: ${label}`);
      }
    });
  });
  const sheets = (['peptide', 'steroid', 'SARM', 'supplement', 'supply'] as const)
    .map((kind) => counts[kind])
    .filter((value): value is LiveCount => value !== null && value !== undefined);
  if (sheets.length === 5) {
    const total = sheets.reduce((sum, value) => sum + value.count, 0);
    const node = document.querySelector('[data-live-count="sheets"]');
    if (node) {
      node.textContent = total.toLocaleString('pt-BR');
    }
    const unit = document.querySelector('[data-live-count="sheets-unit"]');
    if (unit) {
      unit.textContent = total === 1 ? 'ficha aberta' : 'fichas abertas';
    }
  }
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
