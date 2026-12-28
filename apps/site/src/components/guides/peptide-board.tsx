'use client';

import {
  useEffect, useMemo, useRef, useState,
} from 'react';
import { openPage, useAddress } from '../../lib/address';
import { readQuery, type CatalogQuery } from '../../lib/catalog-query';
import SiteLocale from '../../lib/site-locale';
import { useSiteLocale } from '../site-locale-provider';
import {
  peptideFrontHref, peptideHref, peptidePageHref, peptideStage, peptideStageHref, peptideStart,
  type PeptideRow, type PeptideStage,
} from '../../lib/peptide-list';
import { PeptideDesktopHero } from './peptide-desktop-hero';
import { packOf, type PeptideHero } from './peptide-hero';
import { PeptidePhoneHero } from './peptide-phone-hero';

/**
 * The peptides of the result, with the chosen one in the scene (005/FR-029). The wide screen
 * and the phone each have their own hero, over the same address.
 */
export function PeptideBoard({
  rows, query, asked = '', searched,
}: {
  rows: PeptideRow[];
  query: CatalogQuery;
  asked?: string;
  /** The peptide the address names, even when the filters leave it out of the list. */
  searched: PeptideRow | null;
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
  // Leaving the focus keeps the peptide in the scene while the list still has it.
  const [seen, setSeen] = useState(chosen?.id ?? params.frente ?? '');
  if (chosen && chosen.id !== seen) setSeen(chosen.id);
  if (!chosen && params.frente && params.frente !== seen) setSeen(params.frente);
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
  const row = chosen ?? rows.find(({ id }) => id === seen) ?? rows[start];
  // The static first paint is unfiltered. Do not read that temporary front before hydration
  // selects the address's actual collection (005/AC-029.11, 039/FR-005).
  const actual = typeof window === 'undefined' ? query : readQuery(Object.fromEntries(new URLSearchParams(window.location.search)), '/peptideos');
  const ready = (['q', 'categoria', 'via', 'status', 'evidencia', 'sequencia'] as const)
    .every((key) => query[key] === actual[key]);
  const prop = useMemo(() => (row ? packOf(row) : null), [row]);
  if (!row) return null;
  const palco = peptideStage(params.palco ?? query.palco, row.grade);
  const held = (href: string) => peptideStageHref(href, palco);
  const board: PeptideHero = {
    rows,
    row,
    readingSlug: ready ? row.id : '',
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
    <div ref={root} className="scroll-mt-20 md:flex md:min-h-0 md:flex-1 md:flex-col" data-testid="peptide-board" data-focused={alone}>
      <PeptideDesktopHero {...board} />
      <PeptidePhoneHero {...board} />
    </div>
  );
}
