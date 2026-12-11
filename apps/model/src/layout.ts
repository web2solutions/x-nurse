import {
  areas,
  type Area,
  type EntitySchema,
  type SchemaNode,
} from './types';

export const cardWidth = 300;
export const columnGap = 56;
export const rowGap = 28;
export const columnHeader = 56;
/** Low enough to frame the whole board in one view. */
export const minZoom = 0.2;
export const rowHeight = 19;

export type FieldView = {
  name: string;
  /** Last segment of the dotted name, shown indented under its parent. */
  leaf: string;
  shortType: string;
  obligation: string;
  unique: boolean;
  depth: number;
  typeLabel: string;
  chips: string[];
  rule: string;
  persistence: string;
};

const obligationLabel: Record<string, string> = {
  required: 'obrigatório',
  optional: 'opcional',
  unspecified: 'obrigação não dita',
  conditional: 'condicional',
};

const persistenceLabel: Record<string, string> = {
  stored: 'armazenado',
  derived: 'derivado',
};

export function typeLabel(node: SchemaNode): string {
  if (node.oneOf) {
    return 'one of';
  }
  if (node.type === 'array') {
    const item = node.items;
    if (item?.properties) {
      return 'array of object';
    }
    const itemType = item?.type;
    if (Array.isArray(itemType)) {
      return `array of ${itemType.join(' | ')}`;
    }
    if (typeof itemType === 'string') {
      return `array of ${itemType}`;
    }
    return 'array';
  }
  if (Array.isArray(node.type)) {
    return node.type.join(' | ');
  }
  if (typeof node.type === 'string') {
    return node.type;
  }
  return 'value';
}

/** Compact type for the card: arrays as `x[]`, a format in place of `string`, an enum as `enum`. */
export function shortType(node: SchemaNode): string {
  if (node.enum) {
    return 'enum';
  }
  if (node.format) {
    return node.format;
  }
  const label = typeLabel(node);
  return label.startsWith('array of ') ? `${label.slice('array of '.length)}[]` : label;
}

function chipsFor(node: SchemaNode): string[] {
  const marker = node['x-field'];
  const chips: string[] = [];
  if (marker) {
    chips.push(obligationLabel[marker.obligation] ?? marker.obligation);
    chips.push(persistenceLabel[marker.persistence] ?? marker.persistence);
    if (marker.unique) {
      chips.push(`único: ${marker.unique}`);
    }
    if (marker.unit) {
      chips.push(marker.unit);
    }
    if (marker.source) {
      chips.push(marker.source);
    }
  }
  if (node.enum) {
    chips.push(node.enum.map((value) => String(value)).join(' | '));
  }
  if (node.format) {
    chips.push(node.format);
  }
  if (typeof node.maxLength === 'number') {
    chips.push(`máx. ${node.maxLength} caracteres`);
  }
  if (typeof node.minimum === 'number') {
    chips.push(`mín. ${node.minimum}`);
  }
  if (typeof node.maximum === 'number') {
    chips.push(`máx. ${node.maximum}`);
  }
  if (typeof node.minItems === 'number' || typeof node.maxItems === 'number') {
    const min = node.minItems ?? 0;
    const max = node.maxItems ?? '…';
    chips.push(`${min}–${max} itens`);
  }
  return chips;
}

/** The schema node at a dotted field name, through nested objects and array items. */
export function fieldNode(
  properties: Record<string, SchemaNode>,
  name: string,
): SchemaNode | undefined {
  const [head = '', ...rest] = name.split('.');
  const node = properties[head];
  if (!node || rest.length === 0) {
    return node;
  }
  const inner = node.properties ?? node.items?.properties;
  return inner ? fieldNode(inner, rest.join('.')) : undefined;
}

export function fieldViews(
  properties: Record<string, SchemaNode>,
  depth = 0,
  prefix = '',
): FieldView[] {
  return Object.entries(properties).flatMap(([name, node]) => {
    const marker = node['x-field'];
    const view: FieldView = {
      name: `${prefix}${name}`,
      leaf: name,
      shortType: shortType(node),
      obligation: marker?.obligation ?? '',
      unique: Boolean(marker?.unique),
      depth,
      typeLabel: typeLabel(node),
      chips: chipsFor(node),
      rule: marker?.rule ?? node.description ?? '',
      persistence: marker?.persistence ?? '',
    };
    const nested = node.properties
      ? fieldViews(node.properties, depth + 1, `${prefix}${name}.`)
      : [];
    const itemNested = node.items?.properties
      ? fieldViews(node.items.properties, depth + 1, `${prefix}${name}.`)
      : [];
    return [view, ...nested, ...itemNested];
  });
}

/** Rows a collapsed card shows before the bar that counts the hidden ones. */
export const collapsedRows = 6;

/** Field rows (at least one, for an empty table) plus relationship rows. */
export function cardRowCount(entity: EntitySchema): number {
  return Math.max(1, fieldViews(entity.properties).length) + entity['x-relations'].length;
}

/**
 * Header, the rows a collapsed card shows, and the table padding. A card with more rows than
 * `collapsedRows + 1` shows `collapsedRows` of them and one bar row; hovering expands it.
 */
export function cardHeight(entity: EntitySchema): number {
  return 52 + Math.min(cardRowCount(entity), collapsedRows + 1) * rowHeight;
}

/** Areas that hold at least one of the entities, in board order; empty areas take no column. */
export function presentAreas(entities: readonly EntitySchema[]): Area[] {
  return areas.filter((area) => entities.some((entity) => entity['x-entity'].area === area));
}

export function columnOffset(area: Area, present: readonly Area[] = areas): number {
  const index = Math.max(present.indexOf(area), 0);
  return index * (cardWidth + columnGap);
}

export type Placed = {
  entity: EntitySchema;
  x: number;
  y: number;
  height: number;
};

export type Box = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export function cardBox(item: Placed): Box {
  return {
    x: item.x,
    y: item.y,
    width: cardWidth,
    height: item.height,
  };
}

export function titleBox(area: Area, present: readonly Area[] = areas): Box {
  return {
    x: columnOffset(area, present),
    y: 0,
    width: cardWidth,
    height: 40,
  };
}

export function boxesOverlap(a: Box, b: Box): boolean {
  return a.x < b.x + b.width
    && b.x < a.x + a.width
    && a.y < b.y + b.height
    && b.y < a.y + a.height;
}

export function placeEntities(entities: readonly EntitySchema[]): Placed[] {
  const present = presentAreas(entities);
  const cursor = new Map<Area, number>();
  areas.forEach((area) => {
    cursor.set(area, columnHeader);
  });
  return entities.map((entity) => {
    const { area } = entity['x-entity'];
    const y = cursor.get(area) ?? columnHeader;
    const height = cardHeight(entity);
    cursor.set(area, y + height + rowGap);
    return {
      entity,
      x: columnOffset(area, present),
      y,
      height,
    };
  });
}

export function contentSize(placed: readonly Placed[]): { width: number; height: number } {
  const width = placed.reduce((max, item) => Math.max(max, item.x + cardWidth), cardWidth);
  const height = placed.reduce((max, item) => Math.max(max, item.y + item.height), 200);
  return { width: width + 48, height: height + 48 };
}

/**
 * The box every card sits in, from the board's origin or from a card moved above or left of
 * it, so a frame of the whole board also shows cards dragged there.
 */
export function contentBox(placed: readonly Placed[]): Box {
  const x = placed.reduce((min, item) => Math.min(min, item.x), 0);
  const y = placed.reduce((min, item) => Math.min(min, item.y), 0);
  const { width, height } = contentSize(placed);
  return {
    x, y, width: width - x, height: height - y,
  };
}

export type Viewport = { width: number; height: number };
export type Frame = { zoom: number; panX: number; panY: number };

/** Margin, in screen pixels, between a framed box and the viewport edge. */
export const frameMargin = 24;

/**
 * Zoom and pan that show the whole box in the viewport, no larger than `maxZoom`. The box is
 * centred; a box taller than the viewport at the smallest zoom starts at its top.
 */
export function fitBox(box: Box, viewport: Viewport, maxZoom: number): Frame {
  const roomX = Math.max(1, viewport.width - frameMargin * 2);
  const roomY = Math.max(1, viewport.height - frameMargin * 2);
  const wanted = Math.min(roomX / Math.max(1, box.width), roomY / Math.max(1, box.height));
  const zoom = Math.min(maxZoom, Math.max(minZoom, wanted));
  const fitsTall = box.height * zoom <= roomY;
  return {
    zoom,
    panX: (viewport.width - box.width * zoom) / 2 - box.x * zoom,
    panY: fitsTall
      ? (viewport.height - box.height * zoom) / 2 - box.y * zoom
      : frameMargin - box.y * zoom,
  };
}
