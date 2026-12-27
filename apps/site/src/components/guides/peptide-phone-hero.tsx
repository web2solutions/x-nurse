'use client';

import Link from 'next/link';
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@x-nurse/ui';
import type { ItemFact } from '../../lib/item-facts';
import type { PeptideRow } from '../../lib/peptide-list';
import { CompareToggle } from '../compare-tray';
import { NameStrip } from './name-strip';
import {
  formLabel, noteOf, packOf, pageOf, sceneLabel, type PeptideHero,
} from './peptide-hero';
import { PeptideFront } from './peptide-front';
import { PeptideTexts } from './peptide-texts';
import { PropStage } from './prop-stage';

const round = 'grid size-11 shrink-0 place-items-center rounded-full border border-border bg-background/60 hover:border-[var(--domain)] disabled:pointer-events-none disabled:opacity-40';
const underCamera = [
  'overflow-visible',
  '[&>[role=group]]:bottom-auto [&>[role=group]]:right-0',
  '[&>[role=group]]:-top-12 [&>[role=group]]:translate-x-0',
].join(' ');
const openChip = [
  'inline-flex min-h-11 items-center justify-center rounded-full',
  'border border-[var(--domain)] px-4 text-sm font-semibold',
  'hover:bg-[color-mix(in_srgb,var(--domain)_18%,transparent)]',
].join(' ');

function Actions({ row, open }: { row: PeptideRow; open?: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-2">
      {open ? (
        <button type="button" onClick={open} className={openChip}>
          Abrir
        </button>
      ) : null}
      <Link href={row.href} className={cn(openChip, 'gap-2')}>
        Abrir ficha completa
        <ArrowRight className="size-4" aria-hidden />
      </Link>
      <CompareToggle scope="peptide" slug={row.id} name={row.name} className="min-h-11 px-5 text-sm" />
    </div>
  );
}

function FactGrid({ facts }: { facts: ItemFact[] }) {
  if (!facts.length) return null;
  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border">
      {facts.map(([label, value], index) => (
        <div key={label} className="min-w-0 bg-background px-3 py-2" style={index === facts.length - 1 ? { gridColumnEnd: -1, gridColumnStart: (index % 2) + 1 } : undefined}>
          <dt className="text-xs text-muted">{label}</dt>
          <dd className="text-sm font-semibold leading-snug">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Facts({ row }: { row: PeptideRow }) {
  return (
    <div className="text-center" aria-live="polite" data-front={row.id}>
      <p className="text-sm font-semibold" style={{ color: row.goal.color }}>{row.goal.label}</p>
      <p className="public-display text-2xl leading-tight">{row.name}</p>
    </div>
  );
}

function Notes({ row }: { row: PeptideRow }) {
  return (
    <p className="text-center text-sm leading-snug text-muted">
      {[
        row.status,
        row.life?.text ?? 'Meia-vida não publicada',
        row.storage,
        row.formLabel,
        row.route,
        row.amount,
      ].filter(Boolean).join(' · ')}
    </p>
  );
}

function Pages({
  rows, row, start, turn, front,
}: PeptideHero) {
  const first = Math.floor(start / 5) * 5;
  const last = Math.min(first + 5, rows.length);
  return (
    <div className="min-w-0">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-semibold" aria-live="polite">{`${first + 1}–${last} de ${rows.length}`}</p>
        {rows.length > 5 ? (
          <span className="flex gap-2">
            <button type="button" className={round} aria-label="Peptídeos anteriores" disabled={first === 0} onClick={() => turn(first - 5)}>
              <ChevronLeft className="size-5" aria-hidden />
            </button>
            <button type="button" className={round} aria-label="Próximos peptídeos" disabled={last === rows.length} onClick={() => turn(first + 5)}>
              <ChevronRight className="size-5" aria-hidden />
            </button>
          </span>
        ) : null}
      </div>
      <ol start={first + 1} className="mt-2 grid w-full min-w-0 gap-2" aria-label="Peptídeos">
        {rows.slice(first, last).map((one) => {
          const active = one.id === row.id;
          return (
            <li key={one.id} className="min-w-0">
              <button
                type="button"
                data-lands={active || undefined}
                aria-current={active ? 'true' : undefined}
                onClick={() => front(one.id)}
                className={cn(
                  'grid min-h-12 w-full gap-0.5 rounded-lg border-l-4 px-2.5 py-1 text-left transition-colors',
                  active ? 'bg-[color-mix(in_srgb,var(--domain)_16%,transparent)]' : 'hover:bg-background/50',
                )}
                style={{ borderColor: one.goal.color }}
              >
                <span className="flex items-baseline justify-between gap-2">
                  <span className="text-sm font-semibold">{one.name}</span>
                  <span className="shrink-0 text-sm font-semibold">{one.life?.text ?? <span className="font-normal text-muted">não publicada</span>}</span>
                </span>
                <span className="text-xs leading-snug text-muted whitespace-normal">{noteOf(one)}</span>
                <span className="h-1 w-24 overflow-hidden rounded-full" aria-hidden>
                  {one.life?.share == null ? null : <span className="block h-full rounded-full bg-border"><span className="block h-full rounded-full bg-[var(--domain)]" style={{ width: `${one.life.share * 100}%` }} /></span>}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function FocusBar({
  rows, row, focus, explore,
}: PeptideHero) {
  return (
    <div className="grid gap-2">
      <button type="button" data-lands onClick={() => explore(5)} className="inline-flex min-h-11 shrink-0 items-center gap-1 justify-self-start rounded-full border border-border bg-background/60 pl-2 pr-4 text-sm font-semibold hover:border-[var(--domain)]">
        <ChevronLeft className="size-5" aria-hidden />
        Voltar à lista
      </button>
      <NameStrip nouns="Peptídeos" items={rows} chosen={row.id} onChoose={focus} className="flex-1" />
    </div>
  );
}

/** The phone hero: five peptides, the published reading and the facts one under the other. */
export function PeptidePhoneHero(board: PeptideHero) {
  const view = board.focused
    ? { page: [board.row], row: board.row }
    : pageOf(board.rows, board.start, 5, board.row.id);
  const { row, focused } = { row: view.row, focused: board.focused };
  return (
    <div data-board="phone" className="grid min-w-0 gap-3 overflow-x-hidden px-4 pb-4 md:hidden">
      {focused ? <FocusBar {...board} row={row} /> : null}
      {focused ? (
        <div className="min-w-0" data-packs={1}>
          <PropStage
            prop={board.prop}
            close
            label={sceneLabel({ ...board, row, prop: board.prop })}
            className={cn('h-[19rem]', underCamera)}
          />
        </div>
      ) : null}
      {focused ? (
        <p className="public-display text-center text-2xl leading-tight">{row.name}</p>
      ) : (
        <div className="min-w-0" data-packs={view.page.length}>
          <PropStage
            prop={packOf(row, false)}
            close
            label={formLabel(row)}
            className={cn('h-20', underCamera)}
          />
          <div className="mt-1">
            <Facts row={row} />
          </div>
          <div className="mt-1">
            <PeptideFront slug={row.id} color={row.goal.color} compact />
          </div>
          <div className="mt-2">
            <Notes row={row} />
          </div>
        </div>
      )}
      {focused ? (
        <div className="grid content-start gap-4" data-testid="item-panel">
          <FactGrid facts={row.facts} />
          <PeptideTexts slug={row.id} />
          <Actions row={row} />
        </div>
      ) : (
        <>
          <Actions row={row} open={() => board.focus(row.id)} />
          <Pages {...board} row={row} />
        </>
      )}
    </div>
  );
}
