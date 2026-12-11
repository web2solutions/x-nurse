import {
  focusScale, initialState, layoutOf, nearestFree, placeAllowed, reduce,
  type BoardState, type ZoomDirection,
} from './board';
import {
  edgeGeometry, lensOf, renderBoard, surfaceTransform,
} from './render';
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
  shiftKey?: boolean;
  pointerId?: number;
  currentTarget?: { setPointerCapture?(pointerId: number): void };
  preventDefault?(): void;
};

/** A node the board changes in place while a card is dragged, the board panned, or zoomed. */
export type LiveNode = {
  getAttribute?(name: string): string | null;
  setAttribute?(name: string, value: string): void;
  style?: {
    left?: string;
    top?: string;
    transform?: string;
    setProperty?(name: string, value: string): void;
  };
  textContent?: string | null;
  animate?(keyframes: Record<string, string | number>[], options: MotionOptions): unknown;
};

export type BoardRoot = {
  innerHTML: string;
  activeElement?: { getAttribute(name: string): string | null } | null;
  querySelectorAll?(selector: string): ArrayLike<LiveNode>;
  querySelector?(selector: string): LiveNode & {
    focus?(): void;
    setSelectionRange?(start: number, end: number): void;
    scrollTop?: number;
    clientWidth?: number;
    clientHeight?: number;
    getBoundingClientRect?(): { left: number; top: number };
  } | null;
  addEventListener(type: string, listener: (event: BoardEvent) => void): void;
};

export type MotionOptions = { duration: number; easing: string };

/** A move between two views glides; a hand-driven pan, drag, or wheel follows the pointer. */
const glide: MotionOptions = { duration: 320, easing: 'cubic-bezier(.2, .7, .2, 1)' };

type MotionHost = { matchMedia?(query: string): { matches: boolean } };

function reducedMotion(): boolean {
  const host = globalThis as MotionHost;
  return host.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;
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

type Offset = { dx: number; dy: number };

/** A press on the board: a tap until it moves past four pixels, then a drag or a pan. */
type Press = {
  /** The card pressed, or null for the board's background (a pan). */
  id: string | null;
  distance: number;
  field: string | null;
  relation: string | null;
  lane: string;
  /** The card's offset when it was picked up, where a cancel puts it back. */
  start: Offset;
  /** Where the pointer has carried the card, even onto another card. */
  offset: Offset;
  /** The last place under the pointer where the card may rest; a drop elsewhere returns here. */
  valid: Offset;
  /** The card follows the pointer in place, without repainting the board. */
  live: boolean;
};

/** Board pixels from the viewport edge where a dragged card starts pushing the board along. */
const edgeZone = 36;
const edgeStep = 14;

function sameOffset(a: Offset, b: Offset): boolean {
  return Math.abs(a.dx - b.dx) < 0.5 && Math.abs(a.dy - b.dy) < 0.5;
}

export function bindBoard(root: BoardRoot, catalog: Catalog, keys?: KeySource): void {
  let state = initialState(catalog);
  // A press on a card is a tap (lock the focus on it) unless it moves far enough to be a drag.
  let drag: Press | null = null;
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
  const announce = (message: string): void => {
    const status = root.querySelector?.('[data-announce]');
    if (status && 'textContent' in status) {
      status.textContent = message;
    }
  };
  const titleOf = (id: string): string => (
    state.catalog.entities.find((item) => item['x-entity'].id === id)?.title ?? id
  );
  // Pan and zoom change only the board's transform, so they update it in place: no repaint.
  const applyView = (): void => {
    const surface = root.querySelector?.('[data-surface]');
    if (!surface?.style) {
      paint(true);
      return;
    }
    surface.style.transform = surfaceTransform(state);
    surface.style.setProperty?.('--lens', lensOf(state.zoom));
    const level = root.querySelector?.('[data-zoom-level]');
    if (level) {
      level.textContent = `${Math.round(state.zoom * 100)}%`;
    }
    shown = { panX: state.panX, panY: state.panY, zoom: state.zoom };
  };
  const cardNode = (id: string) => root.querySelector?.(`article[data-entity="${id}"]`);
  // While a card is dragged it and its curves move in place; the board repaints on the drop.
  // It returns the last place where the card may rest.
  const moveLive = (press: Press & { id: string }): Offset => {
    const allowed = placeAllowed(state, press.id, press.offset);
    const valid = allowed ? press.offset : press.valid;
    const card = cardNode(press.id);
    if (!card?.style || !card.setAttribute) {
      state = reduce(state, { type: 'place', id: press.id, ...valid });
      paint(true);
      return valid;
    }
    const placed = layoutOf({ ...state, offsets: { ...state.offsets, [press.id]: press.offset } });
    const byId = new Map(placed.map((item) => [item.entity['x-entity'].id, item]));
    const self = byId.get(press.id);
    if (self) {
      card.style.left = `${Math.round(self.x)}px`;
      card.style.top = `${Math.round(self.y)}px`;
    }
    card.setAttribute('data-blocked', allowed ? 'false' : 'true');
    const ends = root.querySelectorAll?.(`[data-from="${press.id}"], [data-to="${press.id}"]`) ?? [];
    Array.from(ends).forEach((node) => {
      const from = byId.get(node.getAttribute?.('data-from') ?? '');
      const to = byId.get(node.getAttribute?.('data-to') ?? '');
      if (!from || !to) {
        return;
      }
      const curve = edgeGeometry(from, to, Number(node.getAttribute?.('data-index') ?? 0));
      if (node.getAttribute?.('data-edge-label') === null) {
        node.setAttribute?.('d', curve.d);
        return;
      }
      node.setAttribute?.('x', String(curve.labelX));
      node.setAttribute?.('y', String(curve.labelY));
    });
    return valid;
  };
  const pickUp = (id: string): void => {
    const card = cardNode(id);
    if (card?.setAttribute) {
      card.setAttribute('data-dragging', 'true');
      root.querySelector?.('[data-screen]')?.setAttribute?.('data-dnd', 'true');
      announce(`${titleOf(id)} em movimento. Solte para deixar; Esc cancela.`);
      return;
    }
    state = reduce(state, { type: 'dragging', id });
  };
  // Drop where the pointer is, or on the nearest free place when that one is taken; a cancel
  // goes home.
  const putDown = (press: Press & { id: string }, cancel: boolean): void => {
    const free = cancel ? null : nearestFree(state, press.id, press.offset);
    const target = cancel ? press.start : free ?? press.valid;
    const missed = { dx: press.offset.dx - target.dx, dy: press.offset.dy - target.dy };
    state = reduce(reduce(state, { type: 'place', id: press.id, ...target }), { type: 'dragging', id: null });
    paint(true);
    if (!sameOffset(press.offset, target) && !reducedMotion()) {
      cardNode(press.id)?.animate?.([
        { transform: `translate(${Math.round(missed.dx)}px, ${Math.round(missed.dy)}px)` },
        { transform: 'translate(0, 0)' },
      ], glide);
    }
    let message = `${titleOf(press.id)} movido.`;
    if (cancel) {
      message = `Movimento de ${titleOf(press.id)} cancelado.`;
    } else if (free && !sameOffset(press.offset, target)) {
      message = `${titleOf(press.id)} encaixado no lugar livre mais próximo.`;
    } else if (!free) {
      message = `${titleOf(press.id)} ficou no último lugar livre: não há espaço perto do destino.`;
    }
    announce(message);
  };
  const cancelDrag = (): boolean => {
    const press = drag;
    if (!press?.id || !press.live) {
      return false;
    }
    drag = null;
    suppressClick = true;
    putDown({ ...press, id: press.id }, true);
    return true;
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
    if (event.key === 'Escape' && !cancelDrag()) {
      closeFocus();
    }
  });
  const arrows: Record<string, Offset> = {
    ArrowLeft: { dx: -1, dy: 0 },
    ArrowRight: { dx: 1, dy: 0 },
    ArrowUp: { dx: 0, dy: -1 },
    ArrowDown: { dx: 0, dy: 1 },
  };
  root.addEventListener('keydown', (event) => {
    const key = event.key ?? '';
    if (key === 'Escape' && !keys) {
      if (!cancelDrag()) {
        closeFocus();
      }
      return;
    }
    const entity = event.target?.closest?.('[data-entity]')?.getAttribute('data-entity') ?? null;
    const arrow = arrows[key];
    if (arrow && entity) {
      // The keyboard way to drag (WCAG 2.5.7): the arrows move the focused card, Shift farther.
      event.preventDefault?.();
      const step = event.shiftKey ? 40 : 8;
      const before = state.offsets;
      state = reduce(state, {
        type: 'move', id: entity, dx: arrow.dx * step, dy: arrow.dy * step,
      });
      paint(true);
      announce(state.offsets === before
        ? `${titleOf(entity)} não cabe ali.`
        : `${titleOf(entity)} movido.`);
      return;
    }
    if (key !== 'Enter' && key !== ' ') {
      return;
    }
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
    if (act === 'reset-layout') {
      state = reduce(state, { type: 'reset-layout' });
      paint();
      announce('Cards de volta às suas colunas.');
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
      const start = state.offsets[dragId] ?? { dx: 0, dy: 0 };
      drag = {
        id: dragId,
        distance: 0,
        field: target?.('[data-pick-field]')?.getAttribute('data-pick-field') ?? null,
        relation: target?.('[data-card-relation]')?.getAttribute('data-open') ?? null,
        lane: '',
        start,
        offset: start,
        valid: start,
        live: false,
      };
      if (typeof event.pointerId === 'number') {
        event.currentTarget?.setPointerCapture?.(event.pointerId);
      }
      return;
    }
    const origin = { dx: 0, dy: 0 };
    // A press anywhere on the board's view, cards aside, grabs the stage: also past the edge of
    // the content, in every corner of the view.
    const onStage = Boolean(target?.('[data-viewport]') ?? target?.('[data-surface]'));
    drag = onStage ? {
      id: null,
      distance: 0,
      field: null,
      relation: null,
      lane: target?.('[data-lane]')?.getAttribute('data-lane') ?? '',
      start: origin,
      offset: origin,
      valid: origin,
      live: false,
    } : null;
    if (drag) {
      state = reduce(state, { type: 'panning', active: true });
      paint();
    }
  });
  // Near the viewport's edge a dragged card pushes the board along, so it can go anywhere.
  const edgePush = (event: BoardEvent): Offset => {
    const viewport = root.querySelector?.('[data-viewport]');
    const box = viewport?.getBoundingClientRect?.();
    if (!box || event.clientX === undefined || event.clientY === undefined) {
      return { dx: 0, dy: 0 };
    }
    const x = event.clientX - box.left;
    const y = event.clientY - box.top;
    const push = (at: number, size: number): number => {
      if (at < edgeZone) {
        return edgeStep;
      }
      return at > size - edgeZone ? -edgeStep : 0;
    };
    return {
      dx: push(x, viewport?.clientWidth ?? 0),
      dy: push(y, viewport?.clientHeight ?? 0),
    };
  };
  // While the pointer rests near the edge, the board keeps moving, one step a frame.
  type Frames = { requestAnimationFrame?(callback: () => void): number };
  const frames = globalThis as Frames;
  let lastPoint: BoardEvent | null = null;
  let pushing = false;
  const pushStep = (): boolean => {
    const press = drag;
    if (!press?.id || !press.live || !lastPoint) {
      return false;
    }
    const push = edgePush(lastPoint);
    if (push.dx === 0 && push.dy === 0) {
      return false;
    }
    state = reduce(state, { type: 'pan', ...push });
    applyView();
    const moved = {
      ...press,
      id: press.id,
      offset: {
        dx: press.offset.dx - push.dx / state.zoom,
        dy: press.offset.dy - push.dy / state.zoom,
      },
    };
    moved.valid = moveLive(moved);
    drag = moved;
    return true;
  };
  const keepPushing = (): void => {
    if (pushing || !frames.requestAnimationFrame) {
      return;
    }
    pushing = true;
    const tick = (): void => {
      if (pushStep()) {
        frames.requestAnimationFrame?.(tick);
        return;
      }
      pushing = false;
    };
    frames.requestAnimationFrame(tick);
  };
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
    if (!drag.id) {
      state = reduce(state, { type: 'pan', dx, dy });
      applyView();
      return;
    }
    const press = { ...drag, id: drag.id };
    press.offset = { dx: press.offset.dx + dx / state.zoom, dy: press.offset.dy + dy / state.zoom };
    if (!press.live && press.distance > 4) {
      press.live = true;
      pickUp(press.id);
    }
    if (press.live) {
      press.valid = moveLive(press);
    }
    drag = press;
    lastPoint = event;
    if (!press.live) {
      return;
    }
    if (frames.requestAnimationFrame) {
      keepPushing();
      return;
    }
    // Without animation frames (a test host) each move pushes once.
    pushStep();
  });
  const release = (cancel: boolean): void => {
    const press = drag;
    drag = null;
    lastPoint = null;
    // Only a real drag or pan spends the click that follows; a tap's click, when the browser
    // still sends one after the repaint, repeats the same focus and changes nothing.
    suppressClick = (press?.distance ?? 0) > 4;
    if (press?.id && press.live) {
      putDown({ ...press, id: press.id }, cancel);
      return;
    }
    if (press?.id && press.distance <= 4 && !cancel) {
      // A tap on a relationship row goes to the entity it points to; anywhere else on the card
      // locks the focus on the card, on the pressed field when there is one.
      state = press.relation
        ? reduce(state, { type: 'reveal', id: press.relation })
        : reduce(state, { type: 'reveal', id: press.id, field: press.field });
      paint();
      return;
    }
    let next = reduce(reduce(state, { type: 'dragging', id: null }), { type: 'panning', active: false });
    if (press && isArea(press.lane) && press.distance <= 4 && !cancel) {
      // A tap on a domain column, outside its cards, locks the focus on that domain.
      next = reduce(next, { type: 'jump', area: press.lane });
      state = next;
      paint();
      return;
    }
    if (next.dragging !== state.dragging || next.panning !== state.panning) {
      state = next;
      paint(true);
    }
  };
  root.addEventListener('pointerup', () => release(false));
  root.addEventListener('pointercancel', () => release(true));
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
    applyView();
  });
}
