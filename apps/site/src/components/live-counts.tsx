'use client';

import { useEffect } from 'react';
import { ApiClient, type Product } from '@x-nurse/contracts';
import { useSiteNumber, useSiteSay } from './site-locale-provider';
import { BROWSER_API_URL } from '../lib/browser-api';
import { sectionOf } from '../lib/catalog';
import type { DomainKind } from '../lib/home-domains';
import { harmItems } from '../lib/harm-items';

const REFRESH_MS = 60_000;

const api = new ApiClient(BROWSER_API_URL, (input, init) => fetch(input, {
  ...init,
  credentials: 'omit',
}));

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many);

type LiveCount = { count: number; unit: string };

type Counts = Partial<Record<DomainKind, LiveCount | null>>;

async function readCounts(say: (source: string) => string): Promise<Counts> {
  const [products, foods, stacks, exercises, programs, contexts, evidence] = await Promise.all([
    api.publicProducts().then((list) => list, () => null),
    api.publicFoods().then((list) => list.length, () => null),
    api.publicStacks().then((list) => list.length, () => null),
    api.publicExerciseCatalog().then((list) => list.exercises.length, () => null),
    api.publicProgramCatalog().then((list) => list.programs.length, () => null),
    api.publicHarmControl().catch(() => null),
    api.publicCollaterals().then((known) => known.evidence, () => null),
  ]);
  const listed = products?.filter((product: Product) => sectionOf(product.type)) ?? null;
  const counts: Counts = {
    food: foods === null ? null : { count: foods, unit: plural(foods, say('alimento'), say('alimentos')) },
    exercise: exercises === null ? null : { count: exercises, unit: plural(exercises, say('exercício'), say('exercícios')) },
    program: programs === null ? null : { count: programs, unit: plural(programs, say('programa'), say('programas')) },
    stack: stacks === null ? null : { count: stacks, unit: plural(stacks, say('combinação'), say('combinações')) },
  };
  (['peptide', 'steroid', 'SARM', 'supplement', 'supply'] as const).forEach((kind) => {
    const items = kind === 'supply'
      ? listed && contexts && evidence && harmItems(listed, contexts, evidence)
      : listed?.filter((product) => product.type === kind);
    // Every failed read is unknown; only supply removes its old paint because its
    // server proof requires omission (023/AC-017.5).
    if (!items) {
      counts[kind] = null;
      return;
    }
    const count = items.length;
    counts[kind] = { count, unit: plural(count, say('ficha'), say('fichas')) };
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

function paint(counts: Counts, format: (value: number) => string): void {
  Object.entries(counts).forEach(([kind, value]) => {
    if (value === null && kind !== 'supply') {
      return;
    }
    const nodes = Array.from(document.querySelectorAll(`[data-live-count="${kind}"]`));
    if (value === null) {
      nodes.forEach((_node, index) => {
        const target = nodes[index];
        if (!target) return;
        target.textContent = '';
        setHostHidden(
          target.closest('[data-live-item]') ?? target.closest('[data-live-section]'),
          true,
        );
      });
      return;
    }
    if (!value) {
      return;
    }
    nodes.forEach((_node, index) => {
      const target = nodes[index];
      if (!target) {
        return;
      }
      const section = target.closest('[data-live-section]');
      const host = target.closest('[data-live-item]') ?? section;
      const label = `${format(value.count)} ${value.unit}`;
      if (value.count < 1) {
        target.textContent = '';
        setHostHidden(host, true);
        return;
      }
      setHostHidden(host, false);
      // The map shows the number large and names the catalog itself (005/FR-052).
      target.textContent = target.getAttribute('data-live-form') === 'number' ? format(value.count) : label;
      if (section?.hasAttribute('aria-label')) {
        const name = section.getAttribute('aria-label')?.split(':')[0] ?? '';
        section.setAttribute('aria-label', `${name}: ${label}`);
      }
    });
  });
}

/** Re-reads public catalog counts after the first paint (005/FR-034). */
export function LiveCounts() {
  const say = useSiteSay();
  const format = useSiteNumber();
  useEffect(() => {
    let cancelled = false;
    let generation = 0;
    const refresh = () => {
      generation += 1;
      const mine = generation;
      readCounts(say).then((counts) => {
        // Focus and interval reads can overlap. Only the newest response may
        // change the visible supply state (023/AC-017.5, PR 392 review).
        if (!cancelled && mine === generation) paint(counts, format);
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
  }, [say, format]);
  return null;
}
