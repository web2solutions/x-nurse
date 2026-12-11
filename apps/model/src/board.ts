import {
  boxesOverlap,
  cardBox,
  columnOffset,
  contentSize,
  fieldViews,
  fitZoom,
  minZoom,
  placeEntities,
  presentAreas,
  titleBox,
  type Placed,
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
};

export type ZoomDirection = 'in' | 'out' | 'reset';

export type BoardAction =
  | { type: 'filter'; query: string }
  | { type: 'zoom'; direction: ZoomDirection; viewportWidth: number }
  | { type: 'pan'; dx: number; dy: number }
  | { type: 'move'; id: string; dx: number; dy: number }
  | { type: 'select'; id: string | null; field?: string | null }
  | { type: 'jump'; area: Area }
  /** Select an entity and pan the board so its card sits near the top left. */
  | { type: 'reveal'; id: string }
  | { type: 'dragging'; id: string | null }
  | { type: 'panning'; active: boolean }
  | { type: 'gaps-only'; active: boolean };

/** Screen gap between the viewport corner and a revealed card. */
const revealMargin = 48;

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

export function initialState(catalog: Catalog): BoardState {
  return {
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
  };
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

export function reduce(state: BoardState, action: BoardAction): BoardState {
  if (action.type === 'filter') {
    return {
      ...state, filter: action.query, selected: null, field: null,
    };
  }
  if (action.type === 'zoom') {
    if (action.direction === 'reset') {
      const size = contentSize(placeEntities(visibleEntities(state)));
      return {
        ...state,
        zoom: fitZoom(action.viewportWidth, size.width),
        panX: 24,
        panY: 24,
      };
    }
    const factor = action.direction === 'in' ? 1.1 : 1 / 1.1;
    return { ...state, zoom: clampZoom(state.zoom * factor) };
  }
  if (action.type === 'jump') {
    const present = presentAreas(visibleEntities(state));
    if (!present.includes(action.area)) {
      return state;
    }
    return { ...state, panX: 24 - columnOffset(action.area, present) * state.zoom, panY: 24 };
  }
  if (action.type === 'reveal') {
    const card = layoutOf(state).find((item) => item.entity['x-entity'].id === action.id);
    if (!card) {
      return { ...state, selected: action.id, field: null };
    }
    return {
      ...state,
      selected: action.id,
      field: null,
      panX: revealMargin - card.x * state.zoom,
      panY: revealMargin - card.y * state.zoom,
    };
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
    return {
      ...state, gapsOnly: action.active, selected: null, field: null, offsets: {},
    };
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
