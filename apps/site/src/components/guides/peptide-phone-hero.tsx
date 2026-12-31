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

const round = 'grid size-11 shrink-0 place-items-center rounded-full border border-border bg-background/60 hover:border-[var(--domain)] disabled:pointer-events-none disabled:opacity-40';
const openChip = [
  'inline-flex min-h-11 items-center justify-center rounded-full',
  'border border-[var(--domain)] px-3 text-xs font-semibold',
  'hover:bg-[color-mix(in_srgb,var(--domain)_18%,transparent)]',
].join(' ');

function Actions({ row, open }: { row: PeptideRow; open?: () => void }) {
  const say = useSiteSay();
  const locale = useSiteLocale();
  return (
    <div className="flex flex-wrap items-center justify-center gap-2">
      {open ? (
        <button type="button" onClick={open} className={openChip}>
          {say('Abrir')}
        </button>
      ) : null}
      <Link href={row.href} aria-label={say('Abrir ficha completa')} className={cn(openChip, 'gap-1')}>
        {locale === 'en' ? 'Details' : 'Ficha'}
        <ArrowRight className="size-3" aria-hidden />
      </Link>
      <CompareToggle scope="peptide" slug={row.id} name={row.name} className="min-h-11 px-2 text-xs" />
    </div>
  );
}

function FactGrid({ facts }: { facts: ItemFact[] }) {
  const say = useSiteSay();
  if (!facts.length) return null;
  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border">
      {facts.map(([label, value], index) => (
        <div key={label} className="min-w-0 bg-background px-3 py-2" style={index === facts.length - 1 ? { gridColumnEnd: -1, gridColumnStart: (index % 2) + 1 } : undefined}>
          <dt className="text-xs text-muted">{say(label)}</dt>
          <dd className="text-sm font-semibold leading-snug">{say(value)}</dd>
        </div>
      ))}
    </dl>
  );
}

function Facts({ row }: { row: PeptideRow }) {
  const say = useSiteSay();
  return (
    <div className="text-center" aria-live="polite" data-front={row.id}>
      <p className="text-xs font-semibold" style={{ color: row.goal.color }}>{say(row.goal.label)}</p>
      <p className="public-display break-words text-base leading-tight">{row.name}</p>
    </div>
  );
}

function Notes({ row }: { row: PeptideRow }) {
  return (
    <p className="text-center text-sm leading-snug text-muted">
      {[
        row.status,
        row.life?.text,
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
  const say = useSiteSay();
  const first = Math.floor(start / 5) * 5;
  const last = Math.min(first + 5, rows.length);
  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="whitespace-nowrap text-xs font-semibold" aria-live="polite">{`${first + 1}–${last} ${say('de')} ${rows.length}`}</p>
        {rows.length > 5 ? (
          <span className="flex gap-2">
            <button type="button" className={round} aria-label={say('Peptídeos anteriores')} disabled={first === 0} onClick={() => turn(first - 5)}>
              <ChevronLeft className="size-5" aria-hidden />
            </button>
            <button type="button" className={round} aria-label={say('Próximos peptídeos')} disabled={last === rows.length} onClick={() => turn(first + 5)}>
              <ChevronRight className="size-5" aria-hidden />
            </button>
          </span>
        ) : null}
      </div>
      <ol start={first + 1} className="mt-2 grid w-full min-w-0 gap-2" aria-label={say('Peptídeos')}>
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
                <span className="grid min-w-0 gap-1 break-words">
                  <span className="text-xs font-semibold">{one.name}</span>
                  {one.life ? <span className="text-xs">{one.life.text}</span> : null}
                </span>
                <span className="text-xs leading-snug text-muted whitespace-normal">{one.goal.label}</span>
                <span className="h-1 w-full max-w-24 overflow-hidden rounded-full" aria-hidden>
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
    <div className="grid gap-2">
      <button type="button" data-lands onClick={() => explore(5)} className="inline-flex min-h-11 shrink-0 items-center gap-1 justify-self-start rounded-full border border-border bg-background/60 pl-2 pr-4 text-sm font-semibold hover:border-[var(--domain)]">
        <ChevronLeft className="size-5" aria-hidden />
        {say('Voltar à lista')}
      </button>
      <NameStrip nouns="Peptídeos" items={rows} chosen={row.id} onChoose={focus} className="flex-1" />
    </div>
  );
}

/** The phone hero: five peptides, the published reading and the facts one under the other. */
export function PeptidePhoneHero(board: PeptideHero) {
  const locale = useSiteLocale();
  const view = board.focused
    ? { page: [board.row], row: board.row }
    : pageOf(board.rows, board.start, 5, board.row.id);
  const { row, focused } = { row: view.row, focused: board.focused };
  if (!focused) {
    return (
    <div data-board="phone" className="grid min-h-0 min-w-0 flex-1 px-3 pb-3 md:hidden">
      <PeptideFront
        slug={board.readingSlug ?? row.id}
        compound={row.id}
        filters={board.filtersPhone}
        color={row.goal.color}
        compact
        introduction={<>
          <Facts row={row} />
          <Actions row={row} open={() => board.focus(row.id)} />
        </>}
        navigation={<Pages {...board} row={row} />}
      />
    </div>
    );
  }
  return (
    <div data-board="phone" className="grid min-h-0 min-w-0 flex-1 content-start gap-3 overflow-auto px-4 pb-4 md:hidden">
      <details data-peptide-filters className="text-sm"><summary>
        {locale === 'en' ? 'Choose a peptide' : 'Escolher peptídeo'}</summary>
        {board.filtersPhone}</details>
      {focused ? <FocusBar {...board} row={row} /> : null}
      {focused ? (
        <div className="min-w-0" data-packs={1}>
          <PublishedPack
            prop={board.prop}
            close
            label={sceneLabel({ ...board, row, prop: board.prop }, locale)}
            className="h-[19rem]"
            controls="below"
          />
        </div>
      ) : null}
      {focused ? (
        <p className="public-display text-center text-2xl leading-tight">{row.name}</p>
      ) : (
        <div className="min-w-0" data-packs={view.page.length}>
          <PublishedPack
            prop={packOf(row, false)}
            close
            label={formLabel(row, locale)}
            className="h-20"
            controls="below"
          />
          <div className="mt-1">
            <Facts row={row} />
          </div>
          <div className="mt-1">
            <PeptideFront slug={board.readingSlug ?? row.id} color={row.goal.color} compact />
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
