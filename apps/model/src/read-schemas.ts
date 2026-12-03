import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  areas,
  type Area,
  type Cardinality,
  type Catalog,
  type EntitySchema,
  type Obligation,
  type Persistence,
} from './types';

const obligations: readonly Obligation[] = ['required', 'optional', 'unspecified', 'conditional'];
const persistences: readonly Persistence[] = ['stored', 'derived'];
const cardinalities: readonly Cardinality[] = ['exactly-one', 'zero-or-one', 'one-or-more', 'many'];

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : 'unreadable schema';
}

export function entitySchemaDirectory(): string {
  return fileURLToPath(new URL('../../../schemas/entities', import.meta.url));
}

function fail(file: string, detail: string): never {
  throw new Error(`${file}: ${detail}`);
}

function asRecord(value: unknown, file: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    fail(file, 'schema must be an object');
  }
  return value as Record<string, unknown>;
}

function asString(value: unknown, file: string, detail: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    fail(file, detail);
  }
  return value;
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === 'string');
}

function checkMarker(file: string, name: string, marker: Record<string, unknown>): void {
  if (!obligations.includes(marker.obligation as Obligation)) {
    fail(file, `field ${name} has a bad obligation`);
  }
  if (!persistences.includes(marker.persistence as Persistence)) {
    fail(file, `field ${name} has a bad persistence`);
  }
  asString(marker.rule, file, `field ${name} needs a rule`);
}

function checkProperties(file: string, label: string, node: Record<string, unknown>): void {
  const properties = asRecord(node.properties, file);
  const required = stringList(node.required);
  const names = Object.keys(properties);
  names.forEach((name) => {
    const record = asRecord(properties[name], file);
    if (!record['x-field'] || typeof record['x-field'] !== 'object' || Array.isArray(record['x-field'])) {
      fail(file, `field ${name} needs x-field`);
    }
    const marker = record['x-field'] as Record<string, unknown>;
    checkMarker(file, name, marker);
    const { obligation } = marker;
    if (obligation === 'required' && !required.includes(name)) {
      fail(file, `${name} is required but not listed`);
    }
    if (required.includes(name) && obligation !== 'required') {
      fail(file, `${name} is listed but not required`);
    }
    if (marker.persistence === 'derived') {
      if (record.readOnly !== true) {
        fail(file, `${name} is derived and must be readOnly`);
      }
      if (obligation === 'required') {
        fail(file, `${name} cannot be required while derived`);
      }
    }
    if (record.properties) {
      checkProperties(file, name, record);
    }
    const { items } = record;
    if (items && typeof items === 'object' && !Array.isArray(items)) {
      const itemRecord = items as Record<string, unknown>;
      if (itemRecord.properties) {
        checkProperties(file, `${name} items`, itemRecord);
      }
    }
  });
  required.forEach((name) => {
    if (!names.includes(name)) {
      fail(file, `${label} required ${name} is not a field`);
    }
  });
}

function parseRelations(file: string, value: unknown): EntitySchema['x-relations'] {
  if (!Array.isArray(value)) {
    fail(file, 'relations must be a list');
  }
  return value.map((item) => {
    const relation = asRecord(item, file);
    const { cardinality } = relation;
    if (!cardinalities.includes(cardinality as Cardinality)) {
      fail(file, 'relation needs a cardinality');
    }
    return {
      name: asString(relation.name, file, 'relation needs a name'),
      target: asString(relation.target, file, 'relation needs a target'),
      cardinality: cardinality as Cardinality,
      rule: asString(relation.rule, file, 'relation needs a rule'),
    };
  });
}

export function parseEntity(value: unknown, file: string): EntitySchema {
  const record = asRecord(value, file);
  const marker = asRecord(record['x-entity'], file);
  const id = asString(marker.id, file, 'missing entity id');
  if (file !== `${id}.schema.json`) {
    fail(file, 'file name must match entity id');
  }
  const { area } = marker;
  if (!areas.includes(area as Area)) {
    fail(file, 'unknown area');
  }
  checkProperties(file, id, record);
  if (marker.gaps !== undefined && !Array.isArray(marker.gaps)) {
    fail(file, 'gaps must be a list');
  }
  const gaps = marker.gaps === undefined ? undefined : stringList(marker.gaps);
  const entity: EntitySchema = {
    $id: asString(record.$id, file, 'missing $id'),
    title: asString(record.title, file, 'missing title'),
    description: asString(record.description, file, 'missing description'),
    type: 'object',
    properties: record.properties as EntitySchema['properties'],
    'x-entity': {
      id,
      source: asString(marker.source, file, 'missing source'),
      area: area as Area,
    },
    'x-relations': parseRelations(file, record['x-relations']),
  };
  if (Array.isArray(record.required)) {
    entity.required = stringList(record.required);
  }
  if (marker.immutable === true) {
    entity['x-entity'].immutable = true;
  }
  if (marker.generated === true) {
    entity['x-entity'].generated = true;
  }
  if (gaps && gaps.length > 0) {
    entity['x-entity'].gaps = gaps;
  }
  return entity;
}

export function readSchemas(
  directory: string,
  clock: () => string = () => new Date().toISOString(),
): Catalog {
  let names: string[];
  try {
    names = readdirSync(directory).filter((name) => name.endsWith('.schema.json')).sort();
  } catch (error) {
    return {
      readAt: clock(),
      entities: [],
      errors: [{ file: directory, message: errorText(error) }],
    };
  }
  const entities: EntitySchema[] = [];
  const errors: Catalog['errors'] = [];
  names.forEach((name) => {
    try {
      const parsed: unknown = JSON.parse(readFileSync(path.join(directory, name), 'utf8'));
      entities.push(parseEntity(parsed, name));
    } catch (error) {
      errors.push({ file: name, message: errorText(error) });
    }
  });
  entities.sort((left, right) => {
    const byArea = areas.indexOf(left['x-entity'].area) - areas.indexOf(right['x-entity'].area);
    if (byArea !== 0) {
      return byArea;
    }
    return left.title.localeCompare(right.title);
  });
  return { readAt: clock(), entities, errors };
}
