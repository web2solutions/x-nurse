import {
  focusScale, initialState, reduce, type BoardState, type ZoomDirection,
} from './board';
import { renderBoard, surfaceTransform } from './render';
import { areas, type Area, type Catalog } from './types';

export type PointTarget = {
  closest?(selector: string): { getAttribute(name: string): string | null } | null;
  value?: string;
};

export type BoardEvent = {
  target: PointTarget | null;
  key?: string;
  movementX?: number;
  movementY?: number;
  deltaX?: number;
  /** 0 pixels, 1 lines (Firefox mouse wheels), 2 pages. */
  deltaMode?: number;
  clientX?: number;
  clientY?: number;
  deltaY?: number;
  ctrlKey?: boolean;
  metaKey?: boolean;
  pointerId?: number;
  currentTarget?: { setPointerCapture?(pointerId: number): void };
  preventDefault?(): void;
};

export type BoardRoot = {
  innerHTML: string;
  activeElement?: { getAttribute(name: string): string | null } | null;
  querySelector?(selector: string): {
    focus?(): void;
    setSelectionRange?(start: number, end: number): void;
    scrollTop?: number;
    clientWidth?: number;
    clientHeight?: number;
    getBoundingClientRect?(): { left: number; top: number };
    animate?(keyframes: Record<string, string | number>[], options: MotionOptions): unknown;
  } | null;
  addEventListener(type: string, listener: (event: BoardEvent) => void): void;
};

export type MotionOptions = { duration: number; easing: string };

/** A move between two views glides; a hand-driven pan, drag, or wheel follows the pointer. */
const glide: MotionOptions = { duration: 320, easing: 'cubic-bezier(.2, .7, .2, 1)' };

type MotionHost = { matchMedia?(query: string): { matches: boolean } };

function reducedMotion(): boolean {
  const host = globalThis as MotionHost;
  return host.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

function focusKey(state: BoardState): string {
  const { focus } = state;
  if (!focus) {
    return '';
  }
  return focus.kind === 'area' ? `area:${focus.area}` : `entity:${focus.id}`;
}

function isArea(value: string): value is Area {
  return (areas as readonly string[]).includes(value);
}

function zoomDirection(act: string): ZoomDirection | null {
  if (act === 'zoom-in') {
    return 'in';
  }
  if (act === 'zoom-out') {
    return 'out';
  }
  return null;
}

/** Where Escape is heard from: the whole page, so it works without focus inside the board. */
export type KeySource = {
  addEventListener(type: 'keydown', listener: (event: { key?: string }) => void): void;
};

export function bindBoard(root: BoardRoot, catalog: Catalog, keys?: KeySource): void {
  let state = initialState(catalog);
  // A press on a card is a tap (lock the focus on it) unless it moves far enough to be a drag.
  let drag: {
    id: string | null;
    distance: number;
    field: string | null;
    relation: string | null;
    lane: string;
  } | null = null;
  let suppressClick = false;
  let paintedPanel: string | null = null;
  const draw = (): void => {
    const view = root;
    const active = view.activeElement ?? null;
    const focusedEntity = active?.getAttribute('data-entity') ?? null;
    const focusedFilter = active !== null && active.getAttribute('data-filter') !== null;
    // The side panel keeps its scroll while it shows the same entity and field (or the decisions).
    const panelScroll = view.querySelector?.('[data-detail]')?.scrollTop ?? 0;
    const panelKey = `${state.selected ?? ''}|${state.field ?? ''}`;
    const samePanel = paintedPanel === panelKey;
    paintedPanel = panelKey;
    view.innerHTML = renderBoard(state);
    const panel = view.querySelector?.('[data-detail]');
    if (panel) {
      panel.scrollTop = samePanel ? panelScroll : 0;
    }
    if (focusedEntity !== null) {
      view.querySelector?.(`[data-entity="${focusedEntity}"]`)?.focus?.();
      return;
    }
    if (focusedFilter) {
      const input = view.querySelector?.('[data-filter]');
      input?.focus?.();
      input?.setSelectionRange?.(Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER);
    }
  };
  // The board frames its scope in the viewport it is drawn in, so each paint measures it and
  // reframes when the size changed (the first paint, or a resized window).
  let shown: Pick<BoardState, 'panX' | 'panY' | 'zoom'> | null = null;
  let shownFocus = '';
  const animate = (instant: boolean): void => {
    const before = shown;
    const focusBefore = shownFocus;
    shown = { panX: state.panX, panY: state.panY, zoom: state.zoom };
    shownFocus = focusKey(state);
    if (instant || !before || reducedMotion()) {
      return;
    }
    const from = surfaceTransform(before);
    const to = surfaceTransform(state);
    if (from !== to) {
      root.querySelector?.('[data-surface]')?.animate?.([{ transform: from }, { transform: to }], glide);
    }
    if (shownFocus !== focusBefore) {
      root.querySelector?.('[data-focus-card]')?.animate?.([
        { opacity: 0, transform: `scale(${focusScale * 0.92})` },
        { opacity: 1, transform: `scale(${focusScale})` },
      ], glide);
    }
  };
  const paint = (instant = false): void => {
    draw();
    const viewport = root.querySelector?.('[data-viewport]');
    const width = viewport?.clientWidth ?? 0;
    const height = viewport?.clientHeight ?? 0;
    const known = state.viewport;
    if (width > 0 && height > 0 && (width !== known.width || height !== known.height)) {
      state = reduce(state, { type: 'viewport', width, height });
      draw();
    }
    animate(instant);
  };
  paint();
  root.addEventListener('input', (event) => {
    state = reduce(state, { type: 'filter', query: event.target?.value ?? '' });
    paint();
  });
  const closeFocus = (): void => {
    state = reduce(state, { type: 'close-focus' });
    paint();
  };
  keys?.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      closeFocus();
    }
  });
  root.addEventListener('keydown', (event) => {
    const key = event.key ?? '';
    if (key === 'Escape' && !keys) {
      closeFocus();
      return;
    }
    if (key !== 'Enter' && key !== ' ') {
      return;
    }
    const entity = event.target?.closest?.('[data-entity]')?.getAttribute('data-entity') ?? null;
    if (!entity) {
      return;
    }
    event.preventDefault?.();
    state = reduce(state, { type: 'reveal', id: entity });
    paint();
  });
  root.addEventListener('click', (event) => {
    // A drag or pan just ended; the click the browser sends after it is not a click.
    if (suppressClick) {
      suppressClick = false;
      return;
    }
    const pick = event.target?.closest?.('[data-pick-field]') ?? null;
    const pickedField = pick?.getAttribute('data-pick-field');
    const pickedEntity = pick?.getAttribute('data-pick-entity');
    if (pickedField && pickedEntity) {
      state = reduce(state, { type: 'select', id: pickedEntity, field: pickedField });
      paint();
      return;
    }
    const inPanel = Boolean(event.target?.closest?.('[data-detail]'));
    const opens = event.target?.closest?.('[data-open]') ?? null;
    if (inPanel && !opens) {
      // Reading the panel (expanding a decision, selecting text) leaves the board as it is.
      return;
    }
    const act = event.target?.closest?.('[data-act]')?.getAttribute('data-act') ?? '';
    const direction = zoomDirection(act);
    if (direction) {
      state = reduce(state, { type: 'zoom', direction });
      paint();
      return;
    }
    if (act === 'close-focus' || act === 'overview') {
      state = reduce(state, { type: act });
      paint();
      return;
    }
    if (act === 'gaps-only') {
      state = reduce(state, { type: 'gaps-only', active: !state.gapsOnly });
      paint();
      return;
    }
    const open = event.target?.closest?.('[data-open]')?.getAttribute('data-open');
    if (typeof open === 'string') {
      state = open === '' ? reduce(state, { type: 'select', id: null }) : reduce(state, { type: 'reveal', id: open });
      paint();
      return;
    }
    const jump = event.target?.closest?.('[data-jump]')?.getAttribute('data-jump') ?? '';
    if (isArea(jump)) {
      state = reduce(state, { type: 'jump', area: jump });
      paint();
      return;
    }
    const entity = event.target?.closest?.('[data-entity]')?.getAttribute('data-entity') ?? null;
    if (entity) {
      state = reduce(state, { type: 'reveal', id: entity });
      paint();
    }
  });
  root.addEventListener('pointerdown', (event) => {
    suppressClick = false;
    const target = event.target?.closest?.bind(event.target);
    if (target?.('[data-focus-card]')) {
      // The large focused card is read and clicked, never dragged or panned from.
      drag = null;
      return;
    }
    const dragId = target?.('[data-drag]')?.getAttribute('data-drag');
    if (dragId) {
      drag = {
        id: dragId,
        distance: 0,
        field: target?.('[data-pick-field]')?.getAttribute('data-pick-field') ?? null,
        relation: target?.('[data-card-relation]')?.getAttribute('data-open') ?? null,
        lane: '',
      };
      if (typeof event.pointerId === 'number') {
        event.currentTarget?.setPointerCapture?.(event.pointerId);
      }
      return;
    }
    drag = target?.('[data-surface]') ? {
      id: null,
      distance: 0,
      field: null,
      relation: null,
      lane: target('[data-lane]')?.getAttribute('data-lane') ?? '',
    } : null;
    if (drag) {
      state = reduce(state, { type: 'panning', active: true });
      paint();
    }
  });
  root.addEventListener('pointermove', (event) => {
    if (!drag) {
      return;
    }
    const dx = event.movementX ?? 0;
    const dy = event.movementY ?? 0;
    if (dx === 0 && dy === 0) {
      return;
    }
    drag.distance += Math.abs(dx) + Math.abs(dy);
    if (drag.id) {
      if (state.dragging !== drag.id && drag.distance > 4) {
        state = reduce(state, { type: 'dragging', id: drag.id });
      }
      state = reduce(state, {
        type: 'move',
        id: drag.id,
        dx: dx / state.zoom,
        dy: dy / state.zoom,
      });
    } else {
      state = reduce(state, { type: 'pan', dx, dy });
    }
    paint(true);
  });
  root.addEventListener('pointerup', () => {
    const press = drag;
    drag = null;
    // Only a real drag or pan spends the click that follows; a tap's click, when the browser
    // still sends one after the repaint, repeats the same focus and changes nothing.
    suppressClick = (press?.distance ?? 0) > 4;
    if (press?.id && press.distance <= 4) {
      // A tap on a relationship row goes to the entity it points to; anywhere else on the card
      // locks the focus on the card, on the pressed field when there is one.
      state = press.relation
        ? reduce(state, { type: 'reveal', id: press.relation })
        : reduce(state, { type: 'reveal', id: press.id, field: press.field });
      state = reduce(state, { type: 'dragging', id: null });
      paint();
      return;
    }
    let next = reduce(reduce(state, { type: 'dragging', id: null }), { type: 'panning', active: false });
    if (press && isArea(press.lane) && press.distance <= 4) {
      // A tap on a domain column, outside its cards, locks the focus on that domain.
      next = reduce(next, { type: 'jump', area: press.lane });
      state = next;
      paint();
      return;
    }
    if (next.dragging !== state.dragging || next.panning !== state.panning) {
      state = next;
      paint();
    }
  });
  root.addEventListener('wheel', (event) => {
    const unit = [1, 40, 800][event.deltaMode ?? 0] ?? 1;
    const deltaX = (event.deltaX ?? 0) * unit;
    const delta = (event.deltaY ?? 0) * unit;
    // Over the board the wheel (and a trackpad pinch, sent with ctrlKey) zooms around the
    // pointer; a sideways swipe pans. Elsewhere, such as the side panel, the page scrolls.
    const overBoard = Boolean(event.target?.closest?.('[data-viewport]'));
    if ((delta === 0 && deltaX === 0) || !overBoard) {
      return;
    }
    event.preventDefault?.();
    if (delta !== 0) {
      const box = root.querySelector?.('[data-viewport]')?.getBoundingClientRect?.();
      const x = (event.clientX ?? 0) - (box?.left ?? 0);
      const y = (event.clientY ?? 0) - (box?.top ?? 0);
      // A pinch sends small fractional steps, a mouse wheel about 100 per notch: both scale evenly.
      const step = Math.max(-100, Math.min(100, delta * (event.ctrlKey || event.metaKey ? 4 : 1)));
      state = reduce(state, {
        type: 'zoom-at', factor: Math.exp(-step * 0.0015), x, y,
      });
    } else {
      state = reduce(state, { type: 'pan', dx: -deltaX, dy: 0 });
    }
    paint(true);
  });
}
