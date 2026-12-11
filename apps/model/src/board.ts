import {
  boxesOverlap,
  cardBox,
  contentBox,
  cardRowCount,
  cardWidth,
  columnGap,
  columnOffset,
  fieldViews,
  fitBox,
  frameMargin,
  minZoom,
  placeEntities,
  presentAreas,
  rowHeight,
  titleBox,
  type Placed,
  type Viewport,
} from './layout';
import {
  type Area,
  type Catalog,
  type EntitySchema,
} from './types';

export type BoardState = {
  catalog: Catalog;
  filter: string;
  panX: number;
  panY: number;
  zoom: number;
  selected: string | null;
  /** Dotted name of the field shown in the panel, inside the selected entity. */
  field: string | null;
  dragging: string | null;
  panning: boolean;
  offsets: Record<string, { dx: number; dy: number }>;
  gapsOnly: boolean;
  /** The locked focus: a domain, or an entity shown large beside its domain column. */
  focus: Focus | null;
  /** Views to return to, one per focus step; closing the focus pops the last one. */
  history: Snapshot[];
  viewport: Viewport;
};

export type Focus = { kind: 'area'; area: Area } | { kind: 'entity'; id: string };

export type Snapshot = Pick<BoardState, 'focus' | 'panX' | 'panY' | 'zoom' | 'selected' | 'field'>;

export type ZoomDirection = 'in' | 'out';

export type BoardAction =
  | { type: 'filter'; query: string }
  | { type: 'zoom'; direction: ZoomDirection }
  /** Zoom by `factor` keeping the board point under (x, y), in viewport pixels, where it is. */
  | { type: 'zoom-at'; factor: number; x: number; y: number }
  /** Leave the focus for the view before it (Esc, or the close button). */
  | { type: 'close-focus' }
  /** Leave every focus and frame the whole board. */
  | { type: 'overview' }
  | { type: 'viewport'; width: number; height: number }
  | { type: 'pan'; dx: number; dy: number }
  | { type: 'move'; id: string; dx: number; dy: number }
  /** Drop a card at an offset from its place in the column; refused where it would overlap. */
  | { type: 'place'; id: string; dx: number; dy: number }
  /** Put every moved card back in its column. */
  | { type: 'reset-layout' }
  | { type: 'select'; id: string | null; field?: string | null }
  /** Lock the focus on a domain. */
  | { type: 'jump'; area: Area }
  /** Lock the focus on an entity (optionally on one of its fields) and select it. */
  | { type: 'reveal'; id: string; field?: string | null }
  | { type: 'dragging'; id: string | null }
  | { type: 'panning'; active: boolean }
  | { type: 'gaps-only'; active: boolean };

/** Gap, in board pixels, between a domain column and the focused entity shown beside it. */
export const focusGap = 32;
/** The focused entity is wider than a column card, so its types are not cut. */
export const focusWidth = Math.round(cardWidth * 1.5);
/** The focused entity is drawn this much larger than the cards in its column. */
export const focusScale = 1.1;
/** Below this zoom the focused entity is no longer comfortable to read; the board pans instead. */
export const focusMinZoom = 0.6;

/** Height, in board pixels before scaling, of the focused entity: header, summary, every row. */
export function focusCardHeight(entity: EntitySchema): number {
  const charsPerLine = Math.max(1, Math.floor((focusWidth - 24) / 6.2));
  const summaryLines = Math.ceil(entity.description.length / charsPerLine);
  return 38 + 12 + summaryLines * 16 + 8 + cardRowCount(entity) * rowHeight;
}

/** Viewport assumed until the board is measured in the page. */
export const defaultViewport: Viewport = { width: 1200, height: 760 };

function clampZoom(value: number): number {
  return Math.min(2, Math.max(minZoom, value));
}

export function visibleEntities(state: BoardState): EntitySchema[] {
  const query = state.filter.trim().toLowerCase();
  const pool = state.gapsOnly
    ? state.catalog.entities.filter((entity) => (entity['x-entity'].gaps?.length ?? 0) > 0)
    : state.catalog.entities;
  if (query === '') {
    return [...pool];
  }
  return pool.filter((entity) => {
    const gaps = (entity['x-entity'].gaps ?? []).join(' ');
    const fields = fieldViews(entity.properties).map((item) => `${item.name} ${item.rule}`).join(' ');
    const relations = entity['x-relations'].map((item) => `${item.name} ${item.target} ${item.rule}`).join(' ');
    const haystack = `${entity.title} ${entity['x-entity'].id} ${entity.description} ${gaps} ${fields} ${relations}`;
    return haystack.toLowerCase().includes(query);
  });
}

export function layoutOf(state: BoardState): Placed[] {
  return placeEntities(visibleEntities(state)).map((item) => {
    const offset = state.offsets[item.entity['x-entity'].id] ?? { dx: 0, dy: 0 };
    return {
      entity: item.entity,
      x: item.x + offset.dx,
      y: item.y + offset.dy,
      height: item.height,
    };
  });
}

/** Zoom keeping the board point under (x, y), in viewport pixels, fixed on screen. */
function zoomAt(state: BoardState, factor: number, x: number, y: number): BoardState {
  const zoom = clampZoom(state.zoom * factor);
  const ratio = zoom / state.zoom;
  return {
    ...state,
    zoom,
    panX: x - (x - state.panX) * ratio,
    panY: y - (y - state.panY) * ratio,
  };
}

function clampFrameZoom(value: number, max: number): number {
  return Math.min(max, Math.max(minZoom, value));
}

/**
 * Pan and zoom for the focus. A domain: its column centred, from its title down. An entity: its
 * column and the large copy beside it centred, zoomed so the whole copy fits the view when it
 * can be read there, and vertically centred (a taller copy starts at the top and the wheel pans).
 * No focus, or a focus with nothing visible: the whole board.
 */
export function frame(state: BoardState): BoardState {
  const cards = layoutOf(state);
  const { width, height } = state.viewport;
  const room = Math.max(1, width - frameMargin * 2);
  const { focus } = state;
  if (focus?.kind === 'entity') {
    const card = cards.find((item) => item.entity['x-entity'].id === focus.id);
    if (card) {
      const span = cardWidth + focusGap + focusWidth * focusScale;
      const tall = focusCardHeight(card.entity) * focusScale;
      const roomY = Math.max(1, height - frameMargin * 2);
      const zoom = Math.min(1.2, Math.max(focusMinZoom, Math.min(room / span, roomY / tall)));
      const top = Math.max(frameMargin, (height - tall * zoom) / 2);
      // When the column and the copy do not both fit, the copy (the main scene) stays whole and
      // the column is cut at the left.
      const panX = span * zoom > room
        ? width - frameMargin - (card.x + span) * zoom
        : width / 2 - (card.x + span / 2) * zoom;
      return {
        ...state,
        zoom,
        panX,
        panY: top - card.y * zoom,
      };
    }
  }
  if (focus?.kind === 'area' && cards.some((item) => item.entity['x-entity'].area === focus.area)) {
    const present = presentAreas(cards.map((item) => item.entity));
    const x = columnOffset(focus.area, present);
    const zoom = clampFrameZoom(room / (cardWidth + columnGap * 2), 1);
    return {
      ...state, zoom, panX: width / 2 - (x + cardWidth / 2) * zoom, panY: frameMargin,
    };
  }
  return { ...state, ...fitBox(contentBox(cards), state.viewport, 1) };
}

function snapshot(state: BoardState): Snapshot {
  return {
    focus: state.focus,
    panX: state.panX,
    panY: state.panY,
    zoom: state.zoom,
    selected: state.selected,
    field: state.field,
  };
}

/**
 * Lock a focus. Moving between two entities (or two domains) replaces the step; a new kind adds
 * one.
 */
function focusOn(
  state: BoardState,
  focus: Focus,
  selected: string | null,
  field: string | null,
): BoardState {
  const sameKind = state.focus?.kind === focus.kind;
  const history = sameKind ? state.history : [...state.history, snapshot(state)];
  return frame({
    ...state, focus, history, selected, field,
  });
}

function overview(state: BoardState): BoardState {
  return frame({
    ...state, focus: null, history: [], selected: null, field: null,
  });
}

export function initialState(catalog: Catalog, viewport: Viewport = defaultViewport): BoardState {
  return frame({
    catalog,
    filter: '',
    panX: 24,
    panY: 24,
    zoom: 1,
    selected: null,
    field: null,
    dragging: null,
    panning: false,
    offsets: {},
    gapsOnly: false,
    focus: null,
    history: [],
    viewport,
  });
}

function moveIsBlocked(cards: readonly Placed[], id: string): boolean {
  const moving = cards.find((item) => item.entity['x-entity'].id === id);
  if (!moving) {
    return true;
  }
  const box = cardBox(moving);
  const hitsCard = cards.some((item) => (
    item.entity['x-entity'].id !== id && boxesOverlap(box, cardBox(item))
  ));
  const present = presentAreas(cards.map((item) => item.entity));
  const hitsTitle = present.some((area) => boxesOverlap(box, titleBox(area, present)));
  return hitsCard || hitsTitle;
}

/** Whether a card may rest at this offset: not on another card nor on a column title. */
export function placeAllowed(
  state: BoardState,
  id: string,
  offset: { dx: number; dy: number },
): boolean {
  return !moveIsBlocked(layoutOf({ ...state, offsets: { ...state.offsets, [id]: offset } }), id);
}

/** Ring spacing and reach, in board pixels, of the search for a free place near a drop. */
const searchStep = 12;
const searchRings = 60;
const searchAngles = 24;

/**
 * The free place nearest to `offset` where the card may rest, searched in rings around it, or
 * null when there is none within reach.
 */
export function nearestFree(
  state: BoardState,
  id: string,
  offset: { dx: number; dy: number },
): { dx: number; dy: number } | null {
  if (placeAllowed(state, id, offset)) {
    return offset;
  }
  const rings = Array.from({ length: searchRings }, (_, ring) => (ring + 1) * searchStep);
  const candidates = rings.flatMap((radius) => Array.from({ length: searchAngles }, (_, step) => {
    const angle = (step / searchAngles) * Math.PI * 2;
    return {
      dx: Math.round(offset.dx + Math.cos(angle) * radius),
      dy: Math.round(offset.dy + Math.sin(angle) * radius),
    };
  }));
  return candidates.find((candidate) => placeAllowed(state, id, candidate)) ?? null;
}

export function reduce(state: BoardState, action: BoardAction): BoardState {
  if (action.type === 'filter') {
    return overview({ ...state, filter: action.query });
  }
  if (action.type === 'zoom') {
    const factor = action.direction === 'in' ? 1.1 : 1 / 1.1;
    return zoomAt(state, factor, state.viewport.width / 2, state.viewport.height / 2);
  }
  if (action.type === 'zoom-at') {
    return zoomAt(state, action.factor, action.x, action.y);
  }
  if (action.type === 'overview') {
    return overview(state);
  }
  if (action.type === 'close-focus') {
    const previous = state.history.at(-1);
    if (!previous) {
      return state.focus ? overview(state) : state;
    }
    return { ...state, ...previous, history: state.history.slice(0, -1) };
  }
  if (action.type === 'viewport') {
    if (action.width < 1 || action.height < 1) {
      return state;
    }
    return frame({ ...state, viewport: { width: action.width, height: action.height } });
  }
  if (action.type === 'jump') {
    const present = presentAreas(visibleEntities(state));
    if (!present.includes(action.area)) {
      return state;
    }
    return focusOn(state, { kind: 'area', area: action.area }, null, null);
  }
  if (action.type === 'reveal') {
    const visible = visibleEntities(state).some((item) => item['x-entity'].id === action.id);
    if (!visible) {
      return { ...state, selected: action.id, field: null };
    }
    return focusOn(state, { kind: 'entity', id: action.id }, action.id, action.field ?? null);
  }
  if (action.type === 'pan') {
    return { ...state, panX: state.panX + action.dx, panY: state.panY + action.dy };
  }
  if (action.type === 'dragging') {
    return { ...state, dragging: action.id };
  }
  if (action.type === 'panning') {
    return { ...state, panning: action.active };
  }
  if (action.type === 'gaps-only') {
    return overview({ ...state, gapsOnly: action.active, offsets: {} });
  }
  if (action.type === 'place') {
    const offset = { dx: action.dx, dy: action.dy };
    if (!placeAllowed(state, action.id, offset)) {
      return state;
    }
    // A card back in its own place is not a moved card.
    const others = Object.fromEntries(Object.entries(state.offsets)
      .filter(([key]) => key !== action.id));
    const home = Math.abs(offset.dx) < 0.5 && Math.abs(offset.dy) < 0.5;
    return { ...state, offsets: home ? others : { ...others, [action.id]: offset } };
  }
  if (action.type === 'reset-layout') {
    return frame({ ...state, offsets: {} });
  }
  if (action.type === 'move') {
    const current = state.offsets[action.id] ?? { dx: 0, dy: 0 };
    const next: BoardState = {
      ...state,
      offsets: {
        ...state.offsets,
        [action.id]: { dx: current.dx + action.dx, dy: current.dy + action.dy },
      },
    };
    if (moveIsBlocked(layoutOf(next), action.id)) {
      return state;
    }
    return next;
  }
  return { ...state, selected: action.id, field: action.id === null ? null : action.field ?? null };
}
