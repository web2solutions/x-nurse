import { describe, expect, it } from 'vitest';

import { bindBoard, type BoardEvent, type BoardRoot } from './attach';
import {
  initialState, layoutOf, reduce, visibleEntities,
} from './board';
import { placeEntities } from './layout';
import type { Catalog, EntitySchema } from './types';

function entity(id: string, area: EntitySchema['x-entity']['area'] = 'identity'): EntitySchema {
  return {
    $id: `https://x-nurse.local/schemas/${id}.schema.json`,
    title: id,
    description: `${id} entity`,
    type: 'object',
    properties: {
      name: {
        type: 'string',
        'x-field': { obligation: 'required', persistence: 'stored', rule: 'Name' },
      },
    },
    required: ['name'],
    'x-entity': { id, source: '001', area },
    'x-relations': id === 'account'
      ? [{
        name: 'group', target: 'group', cardinality: 'exactly-one', rule: 'An owner account has one group',
      }]
      : [],
  };
}

function catalog(): Catalog {
  return {
    readAt: 't',
    errors: [],
    entities: [entity('account'), entity('group')],
  };
}

type Listener = (event: BoardEvent) => void;

function harness(): BoardRoot & { fire: (type: string, event: BoardEvent) => void } {
  const listeners = new Map<string, Listener[]>();
  return {
    innerHTML: '',
    addEventListener(type, listener) {
      const list = listeners.get(type) ?? [];
      list.push(listener);
      listeners.set(type, list);
    },
    fire(type, event) {
      (listeners.get(type) ?? []).forEach((listener) => listener(event));
    },
  };
}

function closest(map: Record<string, string | null>) {
  return (selector: string) => {
    if (!(selector in map)) {
      return null;
    }
    const value = map[selector] ?? null;
    return { getAttribute: () => value };
  };
}

function scaleOf(html: string): number {
  const match = /scale\(([0-9.]+)\)/.exec(html);
  return Number(match?.[1]);
}

function a11yHarness() {
  const root = harness();
  const combined = Object.assign(root, {
    focused: null as string | null,
    caret: -1,
    activeElement: null as { getAttribute(name: string): string | null } | null,
    querySelector(selector: string) {
      const marker = selector.replace('[', '').replace(']', '');
      if (!combined.innerHTML.includes(marker)) {
        return null;
      }
      return {
        focus() {
          combined.focused = selector;
        },
        setSelectionRange(start: number) {
          combined.caret = start;
        },
      };
    },
  });
  return combined;
}

describe('canvas interaction', () => {
  it('filters, pans, zooms, and moves a card', () => {
    const start = initialState(catalog());
    expect(visibleEntities({ ...start, filter: '   ' })).toHaveLength(2);
    expect(start.zoom).toBe(1);
    expect(initialState(catalog()).zoom).toBe(1);
    const filtered = reduce(start, { type: 'filter', query: 'account' });
    expect(visibleEntities(filtered).map((item) => item['x-entity'].id)).toEqual(['account']);
    expect(filtered.selected).toBeNull();
    const zoomed = reduce(start, { type: 'zoom', direction: 'in', viewportWidth: 1280 });
    expect(zoomed.zoom).toBeGreaterThan(start.zoom);
    const back = reduce(zoomed, { type: 'zoom', direction: 'out', viewportWidth: 1280 });
    expect(back.zoom).toBeCloseTo(start.zoom);
    const capped = reduce({ ...start, zoom: 2 }, { type: 'zoom', direction: 'in', viewportWidth: 1280 });
    expect(capped.zoom).toBe(2);
    const floored = reduce({ ...start, zoom: 0.25 }, { type: 'zoom', direction: 'out', viewportWidth: 1280 });
    expect(floored.zoom).toBe(0.65);
    expect(reduce(start, { type: 'jump', area: 'catalog' })).toBe(start);
    const twoAreas = initialState({ ...catalog(), entities: [entity('account'), entity('blend', 'catalog')] });
    const jumped = reduce({ ...twoAreas, panY: 90 }, { type: 'jump', area: 'catalog' });
    expect(jumped.panX).toBe(24 - (300 + 56));
    expect(jumped.panY).toBe(24);
    const halfJump = reduce({ ...twoAreas, zoom: 0.5 }, { type: 'jump', area: 'catalog' });
    expect(halfJump.panX).toBe(24 - (300 + 56) * 0.5);
    const blend = layoutOf(twoAreas).find((item) => item.entity['x-entity'].id === 'blend');
    const revealed = reduce({ ...twoAreas, zoom: 0.5, field: 'x' }, { type: 'reveal', id: 'blend' });
    expect(revealed.selected).toBe('blend');
    expect(revealed.field).toBeNull();
    expect(revealed.panX).toBe(48 - (blend?.x ?? 0) * 0.5);
    expect(revealed.panY).toBe(48 - (blend?.y ?? 0) * 0.5);
    const hidden = reduce({ ...twoAreas, panX: 7 }, { type: 'reveal', id: 'nowhere' });
    expect(hidden.selected).toBe('nowhere');
    expect(hidden.panX).toBe(7);
    const reset = reduce(
      {
        ...start, panX: 9, panY: 9, zoom: 2,
      },
      { type: 'zoom', direction: 'reset', viewportWidth: 400 },
    );
    expect(reset.panX).toBe(24);
    expect(reset.panY).toBe(24);
    const panned = reduce(start, { type: 'pan', dx: 5, dy: -3 });
    expect(panned.panX).toBe(start.panX + 5);
    expect(panned.panY).toBe(start.panY - 3);
    const moved = reduce(start, {
      type: 'move', id: 'account', dx: 4, dy: 6,
    });
    const again = reduce(moved, {
      type: 'move', id: 'account', dx: 1, dy: 1,
    });
    expect(again.offsets.account).toEqual({ dx: 5, dy: 7 });
    expect(reduce(start, { type: 'select', id: 'group' }).selected).toBe('group');
    const placed = placeEntities(catalog().entities);
    const account = placed.find((item) => item.entity['x-entity'].id === 'account');
    const group = placed.find((item) => item.entity['x-entity'].id === 'group');
    const blocked = reduce(start, {
      type: 'move', id: 'account', dx: 0, dy: (group?.y ?? 0) - (account?.y ?? 0),
    });
    expect(blocked.offsets.account).toBeUndefined();
    const intoTitle = reduce(start, {
      type: 'move', id: 'account', dx: 0, dy: -40,
    });
    expect(intoTitle.offsets.account).toBeUndefined();
    expect(reduce(start, {
      type: 'move', id: 'missing', dx: 1, dy: 1,
    })).toBe(start);
    expect(reduce(start, { type: 'dragging', id: 'account' }).dragging).toBe('account');
    expect(reduce(start, { type: 'panning', active: true }).panning).toBe(true);
  });

  it('004/AC-015.1 limits the board to entities with gaps', () => {
    const gapped: Catalog = {
      ...catalog(),
      entities: catalog().entities.map((item) => (item['x-entity'].id === 'group'
        ? { ...item, 'x-entity': { ...item['x-entity'], gaps: ['Open question'] } }
        : item)),
    };
    const only = reduce(reduce(initialState(gapped), { type: 'select', id: 'account' }), { type: 'gaps-only', active: true });
    expect(only.selected).toBeNull();
    expect(visibleEntities(only).map((item) => item['x-entity'].id)).toEqual(['group']);
    expect(visibleEntities(reduce(only, { type: 'filter', query: 'account' }))).toHaveLength(0);
  });

  it('004/AC-015.1 and AC-016.1 open entities from the panel and toggle the toolbar', () => {
    const root = harness();
    bindBoard(root, catalog());
    root.fire('click', { target: { closest: closest({ '[data-open]': 'group' }) } });
    expect(root.innerHTML).toContain('data-detail-entity="group"');
    root.fire('pointerdown', { target: { closest: closest({ '[data-drag]': 'group', '[data-pick-field]': 'name' }) } });
    expect(root.innerHTML).toContain('data-field-focus="name"');
    root.fire('pointerup', { target: null });
    root.fire('pointerdown', {
      target: { closest: closest({ '[data-drag]': 'account', '[data-card-relation]': 'group' }) },
    });
    expect(root.innerHTML).toContain('data-detail-entity="group"');
    expect(root.innerHTML).not.toContain('data-dragging="true"');
    root.fire('click', { target: { closest: closest({ '[data-open]': '' }) } });
    expect(root.innerHTML).toContain('data-decisions');
    root.fire('click', { target: { closest: closest({ '[data-act]': 'gaps-only' }) } });
    expect(root.innerHTML).toContain('data-act="gaps-only" aria-pressed="true"');
    expect(root.innerHTML).not.toContain('data-entity="account"');
  });

  it('004/AC-015.1 reads the panel without repainting and keeps its scroll', () => {
    const panel = { scrollTop: 0 };
    const root = Object.assign(harness(), {
      querySelector: (selector: string) => (selector === '[data-detail]' ? panel : null),
    });
    bindBoard(root, catalog());
    const before = root.innerHTML;
    root.fire('click', { target: { closest: closest({ '[data-detail]': '', '[data-entity]': 'account' }) } });
    expect(root.innerHTML).toBe(before);
    root.fire('click', { target: { closest: closest({ '[data-detail]': '', '[data-open]': 'account' }) } });
    panel.scrollTop = 120;
    root.fire('click', { target: { closest: closest({ '[data-act]': 'gaps-only' }) } });
    root.fire('click', { target: { closest: closest({ '[data-act]': 'gaps-only' }) } });
    root.fire('click', { target: { closest: closest({ '[data-act]': 'zoom-in' }) } });
    expect(panel.scrollTop).toBe(0);
    root.fire('click', { target: { closest: closest({ '[data-open]': 'group' }) } });
    panel.scrollTop = 80;
    root.fire('click', { target: { closest: closest({ '[data-act]': 'zoom-in' }) } });
    expect(panel.scrollTop).toBe(80);
    root.fire('click', { target: { closest: closest({ '[data-open]': 'account' }) } });
    expect(panel.scrollTop).toBe(0);
  });

  it('004/AC-019.1 and AC-020.1 pick a field and reveal an opened entity on the board', () => {
    const root = harness();
    bindBoard(root, catalog());
    const translate = (): string => /translate\([^)]*\)/u.exec(root.innerHTML)?.[0] ?? '';
    const before = translate();
    const row = { getAttribute: (name: string) => (name === 'data-pick-field' ? 'name' : 'account') };
    root.fire('click', { target: { closest: (selector: string) => (selector === '[data-pick-field]' ? row : null) } });
    expect(root.innerHTML).toContain('data-field-focus="name"');
    root.fire('click', { target: { closest: closest({ '[data-open]': 'group' }) } });
    expect(root.innerHTML).toContain('data-detail-entity="group"');
    expect(translate()).not.toBe(before);
  });

  it('binds pointer, wheel, and filter events to the board', () => {
    const root = harness();
    bindBoard(root, catalog());
    const before = root.innerHTML;
    root.fire('pointermove', { target: null, movementX: 4, movementY: 4 });
    expect(root.innerHTML).toBe(before);
    root.fire('pointerdown', { target: { closest: closest({ '[data-drag]': 'account' }) } });
    const grabbed = root.innerHTML;
    expect(grabbed).toContain('data-dragging="true"');
    expect(grabbed).toContain('data-selected="true"');
    root.fire('pointermove', { target: null });
    expect(root.innerHTML).toBe(grabbed);
    root.fire('pointermove', { target: null, movementX: 10, movementY: 0 });
    expect(root.innerHTML).not.toBe(grabbed);
    const dragged = root.innerHTML;
    root.fire('pointerup', { target: null });
    expect(root.innerHTML).not.toContain('data-dragging="true"');
    const parkedCard = root.innerHTML;
    root.fire('pointermove', { target: null, movementX: 10, movementY: 0 });
    expect(root.innerHTML).toBe(parkedCard);
    root.fire('click', { target: { closest: closest({ '[data-surface]': '', '[data-entity]': 'account' }) } });
    expect(root.innerHTML).toBe(parkedCard);
    root.fire('pointerdown', { target: { closest: closest({ '[data-surface]': '' }) } });
    expect(root.innerHTML).toContain('data-panning="true"');
    root.fire('pointermove', { target: null, movementX: 12, movementY: 3 });
    expect(root.innerHTML).not.toBe(dragged);
    root.fire('pointerdown', { target: { closest: () => null } });
    const parked = root.innerHTML;
    root.fire('pointermove', { target: null, movementX: 8, movementY: 8 });
    expect(root.innerHTML).toBe(parked);
    const scale = scaleOf(root.innerHTML);
    root.fire('wheel', { target: null, deltaY: 0 });
    expect(scaleOf(root.innerHTML)).toBe(scale);
    root.fire('wheel', { target: null });
    expect(scaleOf(root.innerHTML)).toBe(scale);
    root.fire('wheel', { target: null, deltaY: 12, ctrlKey: true });
    expect(scaleOf(root.innerHTML)).toBe(scale);
    const board = { closest: closest({ '[data-viewport]': '' }) };
    root.fire('wheel', { target: board, deltaY: 12 });
    expect(scaleOf(root.innerHTML)).toBe(scale);
    root.fire('wheel', { target: board, deltaY: 12, ctrlKey: true });
    expect(scaleOf(root.innerHTML)).toBeLessThan(scale);
    root.fire('wheel', { target: board, deltaY: -12, metaKey: true });
    root.fire('input', { target: { value: 'missing-xyz' } });
    expect(root.innerHTML).toContain('data-empty');
    root.fire('input', { target: null });
    expect(root.innerHTML).toContain('data-entity="account"');
    root.fire('click', { target: { closest: closest({ '[data-act]': 'zoom-in' }) } });
    root.fire('click', { target: { closest: closest({ '[data-act]': 'zoom-out' }) } });
    root.fire('click', { target: { closest: closest({ '[data-act]': 'zoom-reset' }) } });
    root.fire('click', { target: { closest: closest({ '[data-jump]': 'identity' }) } });
    expect(root.innerHTML).toContain('translate(24px');
    root.fire('click', { target: { closest: closest({ '[data-jump]': 'nope' }) } });
    root.fire('click', {
      target: { closest: closest({ '[data-act]': 'nope', '[data-entity]': 'account' }) },
    });
    expect(root.innerHTML).toContain('data-selected="true"');
    root.fire('click', { target: null });
    expect(root.innerHTML).not.toContain('data-selected="true"');
    let captured = 0;
    root.fire('pointerdown', {
      target: { closest: closest({ '[data-drag]': 'group' }) },
      pointerId: 3,
      currentTarget: {
        setPointerCapture() {
          captured += 1;
        },
      },
    });
    expect(captured).toBe(1);
    let prevented = 0;
    root.fire('wheel', {
      target: { closest: closest({ '[data-viewport]': '' }) },
      deltaY: 4,
      ctrlKey: true,
      preventDefault() {
        prevented += 1;
      },
    });
    expect(prevented).toBe(1);
  });

  it('selects cards from the keyboard and keeps focus across re-renders', () => {
    const root = a11yHarness();
    bindBoard(root, catalog());
    root.fire('keydown', { key: 'Enter', target: { closest: closest({ '[data-entity]': 'account' }) } });
    expect(root.innerHTML).toContain('data-detail-entity="account"');
    expect(root.innerHTML).toContain('aria-pressed="true"');
    let prevented = 0;
    root.fire('keydown', {
      key: ' ',
      target: { closest: closest({ '[data-entity]': 'group' }) },
      preventDefault() {
        prevented += 1;
      },
    });
    expect(prevented).toBe(1);
    expect(root.innerHTML).toContain('data-detail-entity="group"');
    const parked = root.innerHTML;
    root.fire('keydown', { key: 'a', target: { closest: closest({ '[data-entity]': 'group' }) } });
    expect(root.innerHTML).toBe(parked);
    root.fire('keydown', { key: 'Enter', target: null });
    expect(root.innerHTML).toBe(parked);
    root.activeElement = { getAttribute: (name: string) => (name === 'data-entity' ? 'group' : null) };
    root.fire('input', { target: { value: 'group' } });
    expect(root.focused).toBe('[data-entity="group"]');
    root.fire('input', { target: { value: 'account' } });
    expect(root.focused).toBe('[data-entity="group"]');
    expect(root.innerHTML).not.toContain('data-entity="group" data-drag');
    root.activeElement = { getAttribute: (name: string) => (name === 'data-filter' ? '' : null) };
    root.fire('input', { target: { value: 'acco' } });
    expect(root.focused).toBe('[data-filter]');
    expect(root.caret).toBe(Number.MAX_SAFE_INTEGER);
  });
});
