'use client';

import {
  useEffect, useMemo, useRef, useState,
  type ReactNode,
} from 'react';
import { openPage, useAddress } from '../../lib/address';
import { readQuery, type CatalogQuery } from '../../lib/catalog-query';
import SiteLocale from '../../lib/site-locale';
import ListSelection from '../../lib/list-selection';
import { useSiteLocale } from '../site-locale-provider';
import {
  askedOrder, peptideFrontHref, peptideHref, peptidePageHref, peptideStage, peptideStageHref,
  peptideStart,
  type PeptideRow, type PeptideStage,
} from '../../lib/peptide-list';
import { PeptideDesktopHero } from './peptide-desktop-hero';
import { packOf, pageOf, type PeptideHero } from './peptide-hero';
import { PeptidePhoneHero } from './peptide-phone-hero';
import { PeptideEvolutionProvider } from './peptide-evolution';

/**
 * The peptides of the result, with the chosen one in the scene (005/FR-029). The wide screen
 * and the phone each have their own hero, over the same address.
 */
export function PeptideBoard({
  rows, query, asked = '', searched, filtersDesktop, filtersPhone,
}: {
  rows: PeptideRow[];
  query: CatalogQuery;
  asked?: string;
  /** The peptide the address names, even when the filters leave it out of the list. */
  searched: PeptideRow | null;
  filtersDesktop?: ReactNode;
  filtersPhone?: ReactNode;
}) {
  // The address holds the whole state, so the browser goes back and forward step by step, and
  // these steps do not ask the server for the page again.
  const params = useAddress();
  const locale = useSiteLocale();
  const go = (href: string) => openPage(SiteLocale.publicHref(locale, href));
  const find = (id: string) => rows.find((one) => one.id === id)
    ?? (searched?.id === id ? searched : undefined);
  const chosen = find(params.item ?? '');
  const alone = chosen !== undefined;
  const frontAt = rows.findIndex(({ id }) => id === (params.frente ?? ''));
  const start = Math.min(
    params.inicio ? peptideStart(params.inicio) : Math.max(frontAt, 0),
    Math.max(0, rows.length - 1),
  );
  // Match Tailwind's md breakpoint. Both mounted heroes read only the active viewport's front.
  const [pageSize, setPageSize] = useState<number | null>(null);
  useEffect(() => {
    const media = window.matchMedia('(min-width: 48rem)');
    const follow = () => setPageSize(media.matches ? 10 : 5);
    follow();
    media.addEventListener('change', follow);
    return () => media.removeEventListener('change', follow);
  }, []);
  const root = useRef<HTMLDivElement>(null);
  const before = useRef(alone);
  useEffect(() => {
    if (before.current === alone) return;
    before.current = alone;
    // The pressed item may have left the screen, and the keyboard goes on from what replaced it.
    const { current } = root;
    if (!current) return;
    const held = document.activeElement as HTMLElement | null;
    if (!held?.offsetParent) {
      [...current.querySelectorAll<HTMLElement>('[data-lands]')]
        .find((item) => item.offsetParent !== null)?.focus({ preventScroll: true });
    }
    // A list below the scene, on phones, leaves the peptide above the screen.
    if (current.getBoundingClientRect().top < 0) {
      current.scrollIntoView({ block: 'start' });
    }
  }, [alone]);
  // Before hydration, each CSS layout retains the addressed front within its own page.
  // No reading starts until the viewport resolves which of those layouts is active.
  const addressed = chosen ?? rows.find(({ id }) => id === params.frente) ?? rows[start];
  const row = !chosen && pageSize !== null && rows.length
    ? pageOf(rows, start, pageSize, params.frente ?? '').row
    : addressed;
  // The static first paint is unfiltered. Do not read that temporary front before hydration
  // selects the address's actual collection (005/AC-029.11, 039/FR-005).
  const current = typeof window === 'undefined' ? null : ListSelection.query(window.location.search);
  const actual = current ? readQuery(current, '/peptideos') : query;
  const collection = [
    'q', 'categoria', 'via', 'status', 'evidencia', 'sequencia', 'objetivo', 'faixa', 'ordem',
  ] as const;
  const ready = collection.every((key) => query[key] === actual[key])
    && asked === (current ? askedOrder(current.ordem) : asked);
  const prop = useMemo(() => (row ? packOf(row) : null), [row]);
  if (!row) return <div className="min-h-0 flex-1 overflow-auto p-4">
    {filtersDesktop}{filtersPhone}
  </div>;
  const palco = peptideStage(params.palco ?? query.palco, row.grade);
  const held = (href: string) => peptideStageHref(href, palco);
  const board: PeptideHero = {
    rows,
    filtersDesktop,
    filtersPhone,
    row,
    readingSlug: ready && pageSize !== null ? row.id : '',
    prop,
    page: rows,
    packs: [],
    start,
    palco,
    turn: (next) => go(held(peptidePageHref(query, next, asked))),
    focused: alone,
    focus: (item) => {
      if (!alone || item !== row.id) go(held(peptideHref(query, { item }, asked)));
    },
    front: (id) => go(held(peptideFrontHref(
      query,
      params.inicio ? peptideStart(params.inicio) : 0,
      id,
      asked,
    ))),
    stage: (next: PeptideStage) => {
      const page = params.inicio ? peptideStart(params.inicio) : 0;
      const front = params.frente ?? '';
      const href = front
        ? peptideFrontHref(query, page, front, asked)
        : peptidePageHref(query, page, asked);
      go(peptideStageHref(href, next));
    },
    // The list opens on the page of the peptide that was in focus, with the camera on it.
    explore: (size) => {
      const at = rows.findIndex(({ id }) => id === row.id);
      go(held(peptideFrontHref(query, Math.max(0, Math.floor(at / size) * size), row.id, asked)));
    },
  };
  return (
    <div ref={root} className="flex min-h-0 flex-1 scroll-mt-20 flex-col" data-testid="peptide-board" data-focused={alone}>
      <PeptideEvolutionProvider>
      <PeptideDesktopHero {...board} />
      <PeptidePhoneHero {...board} />
      </PeptideEvolutionProvider>
    </div>
  );
}
