'use client';

import {
  useEffect, useMemo, useRef, useState,
} from 'react';
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@x-nurse/ui';
import { isDrink, plateShapeOf, vesselOf } from '@x-nurse/ui/plate';
import type { Prop } from '@x-nurse/ui/scene-layout';
import { openPage, useAddress } from '../../lib/address';
import Link from '../page-link';
import SiteLocale from '../../lib/site-locale';
import ListSelection from '../../lib/list-selection';
import { useSiteLocale, useSiteNumber, useSiteSay } from '../site-locale-provider';
import {
  chosenFood, listStart, pageHref, plateHref, readFoodQuery, type FoodQuery,
} from '../../lib/food-list';
import type { Micronutrients } from '../../lib/daily-reference';
import type { FoodMeasure } from '../../lib/food-reading';
import {
  labelled, macroTotal, plateProp, type BoardFood,
} from '../../lib/food-scenes';
import { NeedsPanel, NeedsSummary } from './daily-needs';
import { NameStrip } from './name-strip';
import { useAmounts } from './use-amounts';
import { MacroFacts } from './macro-facts';
import { FoodStage } from './food-stage';

const round = 'grid size-11 shrink-0 place-items-center rounded-full border border-border bg-background/60 hover:border-[var(--domain)] disabled:pointer-events-none disabled:opacity-40';

/** A laptop keeps the whole opening in view, also with a filter in force (005/FR-032). */
const restingStage = 'h-[clamp(11rem,calc(100svh-39rem),13rem)]';

/** The camera buttons stand at the side, so they never cover the food. */
const sideCamera = '[&>[role=group]]:bottom-auto [&>[role=group]]:right-0 [&>[role=group]]:top-4 [&>[role=group]]:flex-col';

/** Up close on a phone the scene takes the whole width, so the buttons stand under the food. */
const underCamera = '[&>[role=group]]:bottom-0 [&>[role=group]]:right-1/2 [&>[role=group]]:translate-x-1/2';

/** What both versions of the board show and do. */
type Board = {
  foods: BoardFood[];
  measure: FoodMeasure;
  food: BoardFood;
  plate: Prop | null;
  /** Undefined until they arrive. */
  amounts: Micronutrients | undefined;
  failed: boolean;
  retry: () => void;
  /** The first food of the page the list shows. */
  start: number;
  turn: (start: number) => void;
  /** One food alone, with everything it has. */
  focused: boolean;
  focus: (id: string) => void;
  explore: () => void;
};

/** The only way from the plate to the page of the food. */
function SheetButton({ food, className = '' }: { food: BoardFood; className?: string }) {
  const say = useSiteSay();
  const locale = useSiteLocale();
  return (
    <Link
      href={SiteLocale.publicHref(locale, food.href)}
      className={cn(
        'inline-flex min-h-11 items-center justify-center gap-2 rounded-full',
        'border border-[var(--domain)] px-4 text-sm font-semibold',
        'hover:bg-[color-mix(in_srgb,var(--domain)_18%,transparent)]',
        className,
      )}
    >
      {say('Abrir ficha completa')}
      <ArrowRight className="size-4" aria-hidden />
    </Link>
  );
}

/** The way out of the focus. It takes the keyboard when the pressed item leaves the screen. */
function BackButton({ explore }: Board) {
  const say = useSiteSay();
  return (
    <button type="button" data-lands onClick={explore} className="inline-flex min-h-11 items-center gap-1 rounded-full border border-border bg-background/60 pl-2 pr-4 text-sm font-semibold hover:border-[var(--domain)]">
      <ChevronLeft className="size-5" aria-hidden />
      {say('Voltar à lista')}
    </button>
  );
}

function StepButton({
  back = false, label, disabled = false, onClick,
}: { back?: boolean; label: string; disabled?: boolean; onClick: () => void }) {
  const Icon = back ? ChevronLeft : ChevronRight;
  return (
    <button type="button" className={round} aria-label={label} disabled={disabled} onClick={onClick}>
      <Icon className="size-5" aria-hidden />
    </button>
  );
}

/** Where the visitor is in focus: the way back to the list, and its foods to change to. */
function FocusBar({ className, ...board }: Board & { className: string }) {
  const { foods, food, focus } = board;
  return (
    <div className={className}>
      <span className="shrink-0"><BackButton {...board} /></span>
      <NameStrip nouns="Alimentos" items={foods} chosen={food.id} onChoose={focus} className="flex-1" />
    </div>
  );
}

const sceneLabel = ({ food, plate }: Board, say: (source: string) => string) => {
  const drink = plate?.kind === 'plate' && isDrink(plate.food);
  return `${say(drink ? 'Copo' : 'Prato')} ${say('com 100 g de')} ${food.name} ${say('em 3D')}`;
};

const placeOf = ({ foods, food, measure }: Board, say: (source: string) => string) => {
  const at = foods.findIndex(({ id }) => id === food.id);
  if (at < 0 || !measure.ranked) return '';
  return `${at + 1} ${say('de')} ${foods.length} ${say('em')} ${say(measure.label).toLowerCase()} · `;
};

/**
 * Every food of the result, a page at a time, in the chosen order. Choosing one puts it in focus.
 */
function FoodPages({
  size, className, ...board
}: Board & { size: number; className: string }) {
  const {
    foods, food, measure, start, turn, focus,
  } = board;
  const first = Math.floor(start / size) * size;
  const last = Math.min(first + size, foods.length);
  const most = Math.max(...foods.map(({ macros }) => macros?.[measure.key] ?? 0)) || 1;
  const say = useSiteSay();
  const figure = useSiteNumber();
  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm" aria-live="polite">
          <span className="font-semibold">{say(measure.label)}</span>
          <span className="text-muted">{` · ${first + 1}–${last} ${say('de')} ${foods.length}`}</span>
        </p>
        {foods.length > size ? (
          <span className="flex gap-2">
            <StepButton back label={say('Alimentos anteriores')} disabled={first === 0} onClick={() => turn(first - size)} />
            <StepButton label={say('Próximos alimentos')} disabled={last === foods.length} onClick={() => turn(first + size)} />
          </span>
        ) : null}
      </div>
      <ol start={first + 1} className={cn('mt-2 grid content-start gap-x-3 gap-y-0.5', className)} aria-label={say('Alimentos')}>
        {foods.slice(first, last).map((one, index) => {
          const value = one.macros?.[measure.key] ?? null;
          const active = one.id === food.id;
          return (
            <li key={one.id}>
              <button type="button" data-lands={active || undefined} aria-current={active ? 'true' : undefined} onClick={() => focus(one.id)} className={cn('grid min-h-11 w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 rounded-lg px-2 py-1.5 text-left transition-colors', active ? 'bg-[color-mix(in_srgb,var(--domain)_16%,transparent)]' : 'hover:bg-background/50')}>
                <span className="public-display min-w-6 text-sm text-muted">{first + index + 1}</span>
                <span className="truncate text-sm font-semibold">{one.name}</span>
                <span className="public-display text-sm">{value === null ? say('Sem dado') : `${figure(value, 1)} ${measure.unit}`}</span>
                <span className="col-span-2 col-start-2 mt-1 h-1 overflow-hidden rounded-full bg-border" aria-hidden><span className="block h-full rounded-full" style={{ width: `${((value ?? 0) / most) * 100}%`, backgroundColor: measure.color }} /></span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/**
 * Wide screens. To explore, the plate and the list stand side by side. In focus, the camera goes
 * to the food, the list leaves, and all of its vitamins and minerals take their place.
 */
function DesktopBoard(board: Board) {
  const say = useSiteSay();
  const {
    food, plate, focused, focus, amounts, failed, retry,
  } = board;
  return (
    <div data-board="desktop" className={cn('hidden items-center gap-x-6 gap-y-3 px-8 pb-5 md:grid', focused ? 'grid-cols-[minmax(0,2fr)_minmax(0,3fr)]' : 'grid-cols-2')}>
      {focused ? <FocusBar {...board} className="col-span-2 flex items-center gap-3" /> : null}
      <div key="food">
        <FoodStage key="stage" prop={plate} close={focused} label={sceneLabel(board, say)} className={cn(focused ? 'h-64' : restingStage, sideCamera)} />
        <div aria-live="polite" className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <p className="basis-full">
            <span className="public-display block text-2xl leading-tight">{food.name}</span>
            <span className="block text-sm text-muted">{`${placeOf(board, say)}${say(food.category)} · 100 g`}</span>
          </p>
          {food.macros ? <MacroFacts macros={food.macros} small /> : null}
          <SheetButton food={food} />
        </div>
      </div>
      {focused
        ? (
          <NeedsPanel
            amounts={amounts}
            failed={failed}
            onRetry={retry}
          />
        )
        : <FoodPages {...board} size={10} className="lg:min-h-[14.5rem] lg:grid-flow-col lg:grid-cols-2 lg:grid-rows-5" />}
      {!focused && amounts ? <NeedsSummary amounts={amounts} onOpen={() => focus(food.id)} className="col-span-2" /> : null}
    </div>
  );
}

/** Phones: the same list and the same focus, one under the other. */
function PhoneBoard(board: Board) {
  const say = useSiteSay();
  const {
    food, plate, focused, focus, amounts, failed, retry,
  } = board;
  return (
    <div data-board="phone" className="grid gap-3 px-4 pb-4 md:hidden">
      {focused ? <FocusBar {...board} className="grid gap-2" /> : null}
      <FoodStage key="stage" prop={plate} close={focused} label={sceneLabel(board, say)} className={focused ? cn('h-[19rem]', underCamera) : cn('h-48', sideCamera)} />
      <p className="text-center" aria-live="polite">
        <span className="public-display block text-xl leading-tight">{food.name}</span>
        <span className="block text-sm text-muted">{`${placeOf(board, say)}${say(food.category)} · 100 g`}</span>
      </p>
      {food.macros ? <MacroFacts macros={food.macros} /> : null}
      <SheetButton food={food} />
      {focused
        ? (
          <NeedsPanel
            amounts={amounts}
            failed={failed}
            onRetry={retry}
          />
        )
        : <FoodPages {...board} size={5} className="min-h-[14.5rem]" />}
      {!focused && amounts
        ? <NeedsSummary amounts={amounts} onOpen={() => focus(food.id)} /> : null}
    </div>
  );
}

/**
 * The foods of the result in one list, with the chosen one on the plate. Wide screens and phones
 * have a version each, over the same choice. CSS shows one of them, and the hidden one never
 * starts its 3D scene.
 */
export function FoodBoard({
  foods, measure, color, cut, query, micronutrients, searched,
}: {
  foods: BoardFood[]; measure: FoodMeasure; color: string;
  /** The filters and the order of the list. Others start it again. */
  cut: string;
  query: FoodQuery;
  /** The food the address or the search names, even when the filters leave it out of the list. */
  searched: BoardFood | null;
  /** Vitamins and minerals in 100 g of the food the page opens with. */
  micronutrients: Record<string, Micronutrients>;
}) {
  // The address holds the whole state, so the browser goes back and forward step by step. The page
  // already has the foods, so these steps do not ask the server for it again.
  const params = useAddress();
  const locale = useSiteLocale();
  const go = (href: string) => {
    const [path, search] = href.split('?');
    const prefixed = SiteLocale.publicPath(locale, path ?? '/alimentos');
    openPage(search ? `${prefixed}?${search}` : prefixed);
  };
  const find = (id: string) => foods.find((one) => one.id === id)
    ?? (searched?.id === id ? searched : undefined);
  const chosen = find(chosenFood(params));
  const alone = chosen !== undefined;
  // Leaving the focus keeps the food on the plate, and another result starts again.
  const [plated, setPlated] = useState({ cut, id: chosen?.id ?? searched?.id ?? '' });
  if (plated.cut !== cut) setPlated({ cut, id: chosen?.id ?? searched?.id ?? '' });
  else if (chosen && chosen.id !== plated.id) setPlated({ cut, id: chosen.id });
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
    // A list below the plate, on phones, leaves the food above the screen.
    if (current.getBoundingClientRect().top < 0) {
      current.scrollIntoView({ block: 'start' });
    }
  }, [alone]);
  const food = chosen ?? find(plated.id) ?? foods[0];
  // The static first paint has the whole bank. Read only after the real collection and
  // this board's address selectors have caught up with the browser (005/T-071, 039/FR-005).
  const current = typeof window === 'undefined' ? null : ListSelection.query(window.location.search);
  const actual = current ? readFoodQuery(current) : query;
  const collection = ['q', 'categoria', 'dieta', 'glicemia', 'ordem'] as const;
  const ready = collection.every((key) => query[key] === actual[key])
    && (!current || (chosenFood(params) === chosenFood(current)
      && listStart(params) === listStart(current)));
  const { amounts, failed, retry } = useAmounts(ready ? food?.id : undefined, micronutrients);
  const plate = useMemo(() => (food?.macros ? labelled(plateProp(
    food.macros,
    color,
    macroTotal(food.macros),
    vesselOf(food.name) ?? plateShapeOf(food.name, food.category),
  ), food.macros, locale) : null), [food, color, locale]);
  if (!food) return null;
  const board: Board = {
    foods,
    measure,
    food,
    plate,
    amounts,
    failed,
    retry,
    start: Math.min(listStart(params), Math.max(0, foods.length - 1)),
    turn: (next) => go(pageHref(query, next, params)),
    focused: alone,
    focus: (id) => { if (!alone || id !== food.id) go(plateHref(query, id, params)); },
    // The list opens on the page of the food that was in focus.
    explore: () => go(pageHref(
      query,
      Math.max(0, Math.floor(foods.findIndex(({ id }) => id === food.id) / 5) * 5),
      params,
    )),
  };
  return (
    <div ref={root} className="scroll-mt-20" data-testid="food-board" data-focused={alone}>
      <DesktopBoard {...board} />
      <PhoneBoard {...board} />
    </div>
  );
}
