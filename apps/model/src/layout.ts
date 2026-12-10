import {
  areas,
  type Area,
  type EntitySchema,
  type SchemaNode,
} from './types';

export const cardWidth = 320;
export const columnGap = 56;
export const rowGap = 28;
export const columnHeader = 56;
export const minZoom = 0.65;
export const compactHeight = 96;

export type Density = 'compact' | 'full';

export type FieldView = {
  name: string;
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
    chips.push(node.enum.join(' | '));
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

export function fieldViews(
  properties: Record<string, SchemaNode>,
  depth = 0,
  prefix = '',
): FieldView[] {
  return Object.entries(properties).flatMap(([name, node]) => {
    const marker = node['x-field'];
    const view: FieldView = {
      name: `${prefix}${name}`,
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

function textUnits(text: string): number {
  return Math.max(1, Math.ceil(text.length / 42));
}

export function cardHeight(entity: EntitySchema, density: Density = 'full'): number {
  if (density === 'compact') {
    return compactHeight;
  }
  const fields = fieldViews(entity.properties);
  const rows = Math.max(1, fields.length);
  const descriptionLines = Math.min(2, textUnits(entity.description));
  return 120 + descriptionLines * 22 + rows * 24;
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

export function placeEntities(
  entities: readonly EntitySchema[],
  density: Density = 'full',
): Placed[] {
  const present = presentAreas(entities);
  const cursor = new Map<Area, number>();
  areas.forEach((area) => {
    cursor.set(area, columnHeader);
  });
  return entities.map((entity) => {
    const { area } = entity['x-entity'];
    const y = cursor.get(area) ?? columnHeader;
    const height = cardHeight(entity, density);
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

export function fitZoom(viewportWidth: number, contentWidth: number): number {
  if (viewportWidth < 1 || contentWidth < 1) {
    return 1;
  }
  const scale = (viewportWidth - 32) / contentWidth;
  return Math.min(1, Math.max(minZoom, scale));
}
