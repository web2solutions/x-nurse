import { describe, expect, it } from 'bun:test';

import {
  boxesOverlap,
  cardBox,
  columnHeader,
  contentSize,
  fieldViews,
  fitBox,
  placeEntities,
  titleBox,
  typeLabel,
} from './layout';
import { entitySchemaDirectory, readSchemas } from './read-schemas';
import type { SchemaNode } from './types';

describe('schema field descriptions', () => {
  it('names types the canvas has to show', () => {
    expect(typeLabel({ oneOf: [{ type: 'string' }] })).toBe('one of');
    expect(typeLabel({ type: 'array', items: { type: 'string' } })).toBe('array of string');
    expect(typeLabel({ type: 'array', items: { type: ['number', 'string'] } })).toBe('array of number | string');
    expect(typeLabel({ type: 'array', items: { properties: { citation: { type: 'string' } } } })).toBe('array of object');
    expect(typeLabel({ type: 'array' })).toBe('array');
    expect(typeLabel({ type: ['number', 'string'] })).toBe('number | string');
    expect(typeLabel({ type: 'string' })).toBe('string');
    expect(typeLabel({})).toBe('value');
  });

  it('lists nested fields and keeps an empty board measurable', () => {
    const node: SchemaNode = {
      type: 'array',
      items: { properties: { citation: { type: 'string', description: 'Citation' } } },
    };
    const views = fieldViews({
      references: node,
      plain: { description: 'Plain' },
      note: {
        type: 'object',
        properties: { text: { type: 'string', 'x-field': { obligation: 'optional', persistence: 'stored', rule: 'Text' } } },
      },
      minOnly: { type: 'array', minItems: 1, items: { type: 'string' } },
      maxOnly: { type: 'array', maxItems: 2, items: { type: 'string' } },
    });
    expect(views.map((field) => field.name)).toEqual([
      'references',
      'references.citation',
      'plain',
      'note',
      'note.text',
      'minOnly',
      'maxOnly',
    ]);
    expect(views[2]?.chips).toEqual([]);
    expect(views[5]?.chips.join(' ')).toContain('1–…');
    expect(views[6]?.chips.join(' ')).toContain('0–2');
    expect(contentSize([])).toEqual({ width: 348, height: 248 });
    const viewport = { width: 848, height: 548 };
    expect(fitBox({
      x: 0, y: 0, width: 400, height: 250,
    }, viewport, 1))
      .toEqual({ zoom: 1, panX: 224, panY: 149 });
    expect(fitBox({
      x: 100, y: 50, width: 1600, height: 500,
    }, viewport, 1))
      .toEqual({ zoom: 0.5, panX: -26, panY: 124 });
    expect(fitBox({
      x: 0, y: 100, width: 100, height: 100000,
    }, viewport, 1))
      .toEqual({ zoom: 0.2, panX: 414, panY: 24 - 20 });
    expect(fitBox({
      x: 0, y: 0, width: 0, height: 0,
    }, { width: 0, height: 0 }, 1.6).zoom).toBe(1);
  });

  it('places every card below its area title without overlaps', () => {
    const placed = placeEntities(readSchemas(entitySchemaDirectory()).entities);
    expect(boxesOverlap(
      {
        x: 0, y: 0, width: 10, height: 10,
      },
      {
        x: 5, y: 5, width: 10, height: 10,
      },
    )).toBe(true);
    expect(placed.length).toBeGreaterThan(1);
    placed.forEach((item, index) => {
      expect(item.y).toBeGreaterThanOrEqual(columnHeader);
      expect(boxesOverlap(cardBox(item), titleBox(item.entity['x-entity'].area))).toBe(false);
      placed.slice(index + 1).forEach((other) => {
        expect(boxesOverlap(cardBox(item), cardBox(other))).toBe(false);
      });
    });
  });
});
