import { initialState, reduce, type ZoomDirection } from './board';
import { renderBoard } from './render';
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
  } | null;
  addEventListener(type: string, listener: (event: BoardEvent) => void): void;
};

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
  if (act === 'zoom-reset') {
    return 'reset';
  }
  return null;
}

export function bindBoard(root: BoardRoot, catalog: Catalog, viewportWidth = 1280): void {
  let state = initialState(catalog);
  let drag: { id: string | null; distance: number } | null = null;
  let suppressClick = false;
  let paintedPanel: string | null = null;
  const paint = (): void => {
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
  paint();
  root.addEventListener('input', (event) => {
    state = reduce(state, { type: 'filter', query: event.target?.value ?? '' });
    paint();
  });
  root.addEventListener('keydown', (event) => {
    const key = event.key ?? '';
    if (key !== 'Enter' && key !== ' ') {
      return;
    }
    const entity = event.target?.closest?.('[data-entity]')?.getAttribute('data-entity') ?? null;
    if (!entity) {
      return;
    }
    event.preventDefault?.();
    state = reduce(state, { type: 'select', id: entity });
    paint();
  });
  root.addEventListener('click', (event) => {
    const onSurface = Boolean(event.target?.closest?.('[data-surface]'));
    if (suppressClick && onSurface) {
      suppressClick = false;
      return;
    }
    suppressClick = false;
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
      state = reduce(state, { type: 'zoom', direction, viewportWidth });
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
    state = reduce(state, { type: 'select', id: entity });
    paint();
  });
  root.addEventListener('pointerdown', (event) => {
    const dragId = event.target?.closest?.('[data-drag]')?.getAttribute('data-drag');
    const relationTarget = event.target?.closest?.('[data-card-relation]')?.getAttribute('data-open');
    if (dragId && relationTarget) {
      // A relationship row on a card goes to the entity it points to, instead of grabbing the card.
      state = reduce(state, { type: 'reveal', id: relationTarget });
      paint();
      return;
    }
    if (dragId) {
      drag = { id: dragId, distance: 0 };
      state = reduce(state, { type: 'dragging', id: dragId });
      // The repaint below replaces the card, so the click that follows lands on the root: pick the
      // field here, while the pressed row is still the target.
      const pickedRow = event.target?.closest?.('[data-pick-field]')?.getAttribute('data-pick-field') ?? null;
      state = reduce(state, { type: 'select', id: dragId, field: pickedRow });
      paint();
      if (typeof event.pointerId === 'number') {
        event.currentTarget?.setPointerCapture?.(event.pointerId);
      }
      return;
    }
    const surface = event.target?.closest?.('[data-surface]');
    drag = surface ? { id: null, distance: 0 } : null;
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
      state = reduce(state, {
        type: 'move',
        id: drag.id,
        dx: dx / state.zoom,
        dy: dy / state.zoom,
      });
    } else {
      state = reduce(state, { type: 'pan', dx, dy });
    }
    paint();
  });
  root.addEventListener('pointerup', () => {
    suppressClick = (drag?.distance ?? 0) > 4;
    drag = null;
    const next = reduce(reduce(state, { type: 'dragging', id: null }), { type: 'panning', active: false });
    if (next.dragging !== state.dragging || next.panning !== state.panning) {
      state = next;
      paint();
    }
  });
  root.addEventListener('wheel', (event) => {
    const delta = event.deltaY ?? 0;
    // A plain wheel scrolls the board or the side panel; Ctrl or Cmd with the wheel (a trackpad
    // pinch sends ctrlKey) zooms, and only over the board.
    const overBoard = Boolean(event.target?.closest?.('[data-viewport]'));
    if (delta === 0 || !overBoard || !(event.ctrlKey || event.metaKey)) {
      return;
    }
    event.preventDefault?.();
    const direction: ZoomDirection = delta > 0 ? 'out' : 'in';
    state = reduce(state, { type: 'zoom', direction, viewportWidth });
    paint();
  });
}
