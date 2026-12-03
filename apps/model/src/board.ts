import {
  columnOffset,
  contentSize,
  fieldViews,
  fitZoom,
  minZoom,
  placeEntities,
} from './layout';
import type { Area, Catalog, EntitySchema } from './types';

export type BoardState = {
  catalog: Catalog;
  filter: string;
  panX: number;
  panY: number;
  zoom: number;
  selected: string | null;
  offsets: Record<string, { dx: number; dy: number }>;
};

export type ZoomDirection = 'in' | 'out' | 'reset';

export type BoardAction =
  | { type: 'filter'; query: string }
  | { type: 'zoom'; direction: ZoomDirection; viewportWidth: number }
  | { type: 'pan'; dx: number; dy: number }
  | { type: 'move'; id: string; dx: number; dy: number }
  | { type: 'select'; id: string | null }
  | { type: 'jump'; area: Area };

function clampZoom(value: number): number {
  return Math.min(2, Math.max(minZoom, value));
}

export function visibleEntities(state: BoardState): EntitySchema[] {
  const query = state.filter.trim().toLowerCase();
  if (query === '') {
    return [...state.catalog.entities];
  }
  return state.catalog.entities.filter((entity) => {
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
    offsets: {},
  };
}

export function reduce(state: BoardState, action: BoardAction): BoardState {
  if (action.type === 'filter') {
    return { ...state, filter: action.query, selected: null };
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
    return { ...state, panX: 24 - columnOffset(action.area), panY: 24 };
  }
  if (action.type === 'pan') {
    return { ...state, panX: state.panX + action.dx, panY: state.panY + action.dy };
  }
  if (action.type === 'move') {
    const current = state.offsets[action.id] ?? { dx: 0, dy: 0 };
    return {
      ...state,
      offsets: {
        ...state.offsets,
        [action.id]: { dx: current.dx + action.dx, dy: current.dy + action.dy },
      },
    };
  }
  return { ...state, selected: action.id };
}
