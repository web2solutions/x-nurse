'use client';

import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@x-nurse/ui';
import { useSiteLocale, useSiteSay } from '../site-locale-provider';
import Link from '../page-link';
import type { ItemFact } from '../../lib/item-facts';
import type { PeptideRow } from '../../lib/peptide-list';
import { CompareToggle } from '../compare-tray';
import { NameStrip } from './name-strip';
import {
  formLabel, packOf, pageOf, sceneLabel, type PeptideHero,
} from './peptide-hero';
import { PeptideFront } from './peptide-front';
import { PeptideTexts } from './peptide-texts';
import { PublishedPack } from './published-pack';

const round = [
  'grid size-11 shrink-0 place-items-center rounded-full border border-border',
  'bg-background/60 hover:border-[var(--domain)]',
  'disabled:pointer-events-none disabled:opacity-40',
].join(' ');
const openChip = [
  'inline-flex !min-h-9 items-center justify-center rounded-full',
  'border border-[var(--domain)] px-4 text-sm font-semibold',
  'hover:bg-[color-mix(in_srgb,var(--domain)_18%,transparent)]',
  '!whitespace-nowrap',
].join(' ');

function Actions({ row, open }: { row: PeptideRow; open?: () => void }) {
  const say = useSiteSay();
  return (
    <div className="flex flex-wrap items-center gap-1">
      {open ? (
        <button type="button" onClick={open} className={openChip}>
          {say('Abrir')}
        </button>
      ) : null}
      <Link href={row.href} className={cn(openChip, 'gap-2')}>
        {say('Abrir ficha completa')}
        <ArrowRight className="size-4" aria-hidden />
      </Link>
      <CompareToggle scope="peptide" slug={row.id} name={row.name} className="!min-h-9 px-5 text-sm" />
    </div>
  );
}

function FactGrid({ facts }: { facts: ItemFact[] }) {
  const say = useSiteSay();
  if (!facts.length) return null;
  return (
    <dl className="grid grid-cols-3 gap-px overflow-hidden rounded-xl border border-border bg-border">
      {facts.map(([label, value], index) => (
        <div key={label} className="min-w-0 bg-background px-3 py-2" style={index === facts.length - 1 ? { gridColumnEnd: -1, gridColumnStart: (index % 3) + 1 } : undefined}>
          <dt className="text-xs text-muted">{say(label)}</dt>
          <dd className="text-sm font-semibold leading-snug">{say(value)}</dd>
        </div>
      ))}
    </dl>
  );
}

function Title({ row }: { row: PeptideRow }) {
  const say = useSiteSay();
  return (
    <div aria-live="polite" data-front={row.id}>
      <p className="text-xs font-semibold" style={{ color: row.goal.color }}>{say(row.goal.label)}</p>
      <p className="public-display text-xl leading-tight">{row.name}</p>
    </div>
  );
}

function Pages({
  rows, row, start, turn, front,
}: PeptideHero) {
  const say = useSiteSay();
  const first = Math.floor(start / 10) * 10;
  const last = Math.min(first + 10, rows.length);
  return (
    <div className="min-w-0">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm" aria-live="polite">
          <span className="font-semibold">{`${first + 1}–${last} ${say('de')} ${rows.length}`}</span>
          <span className="text-muted">{say('· meia-vida, barra maior dura mais')}</span>
        </p>
        {rows.length > 10 ? (
          <span className="flex gap-2">
            <button type="button" className={round} aria-label={say('Peptídeos anteriores')} disabled={first === 0} onClick={() => turn(first - 10)}>
              <ChevronLeft className="size-5" aria-hidden />
            </button>
            <button type="button" className={round} aria-label={say('Próximos peptídeos')} disabled={last === rows.length} onClick={() => turn(first + 10)}>
              <ChevronRight className="size-5" aria-hidden />
            </button>
          </span>
        ) : null}
      </div>
      <ol start={first + 1} className="mt-1 grid w-full min-w-0 grid-cols-2 gap-1" aria-label={say('Peptídeos')}>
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
                  {one.life ? <span className="text-sm font-semibold">{one.life.text}</span> : null}
                </span>
                <span className="text-xs leading-snug text-muted whitespace-normal">{one.goal.label}</span>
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
  const say = useSiteSay();
  return (
    <div className="col-span-2 flex items-center gap-3">
      <button type="button" data-lands onClick={() => explore(10)} className="inline-flex !min-h-9 shrink-0 items-center gap-1 rounded-full border border-border bg-background/60 pl-2 pr-4 text-sm font-semibold hover:border-[var(--domain)]">
        <ChevronLeft className="size-5" aria-hidden />
        {say('Voltar à lista')}
      </button>
      <NameStrip nouns="Peptídeos" items={rows} chosen={row.id} onChoose={focus} className="flex-1" />
    </div>
  );
}

/** The wide-screen hero: ten peptides, the published reading of the one in front. */
export function PeptideDesktopHero(board: PeptideHero) {
  const locale = useSiteLocale();
  const view = board.focused
    ? { page: [board.row], row: board.row }
    : pageOf(board.rows, board.start, 10, board.row.id);
  const { row, focused } = { row: view.row, focused: board.focused };
  if (!focused) {
    return (
    <div data-board="desktop" className="hidden min-h-0 min-w-0 flex-1 px-8 pb-4 md:block">
      <PeptideFront
        slug={board.readingSlug ?? row.id}
        compound={row.id}
        filters={board.filtersDesktop}
        color={row.goal.color}
        introduction={<>
          <Title row={row} />
          <Actions row={row} open={() => board.focus(row.id)} />
        </>}
        navigation={<Pages {...board} row={row} />}
      />
    </div>
    );
  }
  return (
    <div data-board="desktop" className="hidden min-h-0 min-w-0 flex-1 items-start gap-x-6 gap-y-2 overflow-auto px-8 pb-2 md:grid md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <details data-peptide-filters className="col-span-2 text-sm"><summary>
        {locale === 'en' ? 'Choose a peptide' : 'Escolher peptídeo'}</summary>
        {board.filtersDesktop}</details>
      {focused ? <FocusBar {...board} row={row} /> : null}
      <div className={cn('grid min-h-0 gap-3', focused ? '' : 'h-full grid-cols-[minmax(11rem,13rem)_minmax(0,1fr)]')}>
        <div className={cn('min-w-0', focused ? '' : 'min-h-0 overflow-hidden')} data-packs={focused ? 1 : view.page.length}>
          {focused ? (
            <PublishedPack
              prop={board.prop}
              close
              label={sceneLabel({ ...board, row, prop: board.prop }, locale)}
              className="h-72"
              controls="below"
            />
          ) : (
            <div className="grid gap-2">
              <PublishedPack
                prop={packOf(row, false)}
                close
                label={formLabel(row, locale)}
                className="h-20"
              />
              <Title row={row} />
              <Actions row={row} open={() => board.focus(row.id)} />
            </div>
          )}
        </div>
        {focused ? null : (
          <div className="h-full min-h-0 overflow-hidden">
            <PeptideFront slug={board.readingSlug ?? row.id} color={row.goal.color} />
          </div>
        )}
      </div>
      {focused ? (
        <div className="grid content-start gap-4" data-testid="item-panel">
          <FactGrid facts={row.facts} />
          <PeptideTexts slug={row.id} />
          <Actions row={row} />
        </div>
      ) : <Pages {...board} row={row} />}
    </div>
  );
}
