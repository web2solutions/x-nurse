import { describe, expect, it } from 'bun:test';

import { bindBoard, type BoardEvent, type BoardRoot } from './attach';
import {
  focusCardHeight, focusGap, focusMinZoom, focusScale, focusWidth,
  initialState, layoutOf, reduce, visibleEntities,
} from './board';
import {
  contentSize, fitBox, placeEntities,
} from './layout';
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
    const zoomed = reduce(start, { type: 'zoom', direction: 'in' });
    expect(zoomed.zoom).toBeGreaterThan(start.zoom);
    const back = reduce(zoomed, { type: 'zoom', direction: 'out' });
    expect(back.zoom).toBeCloseTo(start.zoom);
    const capped = reduce({ ...start, zoom: 2 }, { type: 'zoom', direction: 'in' });
    expect(capped.zoom).toBe(2);
    const floored = reduce({ ...start, zoom: 0.1 }, { type: 'zoom', direction: 'out' });
    expect(floored.zoom).toBe(0.2);
    expect(reduce(start, { type: 'jump', area: 'catalog' })).toBe(start);
    const twoAreas = initialState({ ...catalog(), entities: [entity('account'), entity('blend', 'catalog')] });
    expect(twoAreas.focus).toBeNull();
    const view = twoAreas.viewport;
    const whole = contentSize(layoutOf(twoAreas));
    expect(twoAreas).toMatchObject(fitBox({ x: 0, y: 0, ...whole }, view, 1));
    const blend = layoutOf(twoAreas).find((item) => item.entity['x-entity'].id === 'blend');
    const jumped = reduce({ ...twoAreas, panY: 90 }, { type: 'jump', area: 'catalog' });
    expect(jumped.focus).toEqual({ kind: 'area', area: 'catalog' });
    expect(jumped.zoom).toBe(1);
    expect(jumped.panX).toBe(view.width / 2 - ((blend?.x ?? 0) + 150));
    expect(jumped.panY).toBe(24);
    expect(jumped.history).toHaveLength(1);
    const revealed = reduce({ ...jumped, field: 'x' }, { type: 'reveal', id: 'blend', field: 'name' });
    expect(revealed).toMatchObject({ selected: 'blend', field: 'name', focus: { kind: 'entity', id: 'blend' } });
    expect(revealed.history).toHaveLength(2);
    const span = 300 + focusGap + focusWidth * focusScale;
    if (!blend) {
      throw new Error('blend is not on the board');
    }
    const tall = focusCardHeight(blend.entity) * focusScale;
    const fit = Math.min(1.2, (view.width - 48) / span, (view.height - 48) / tall);
    expect(revealed.zoom).toBeCloseTo(fit);
    expect(revealed.panX).toBeCloseTo(view.width / 2 - ((blend?.x ?? 0) + span / 2) * fit);
    const top = Math.max(24, (view.height - tall * fit) / 2);
    expect(revealed.panY).toBeCloseTo(top - (blend?.y ?? 0) * fit);
    const low = reduce(reduce(twoAreas, { type: 'viewport', width: 3000, height: 60 }), {
      type: 'reveal', id: 'blend',
    });
    expect(low.zoom).toBe(focusMinZoom);
    expect(low.panY).toBeCloseTo(24 - (blend?.y ?? 0) * focusMinZoom);
    const other = reduce(revealed, { type: 'reveal', id: 'account' });
    expect(other.history).toHaveLength(2);
    expect(other.field).toBeNull();
    const closed = reduce(other, { type: 'close-focus' });
    expect(closed).toMatchObject({ focus: { kind: 'area', area: 'catalog' }, panY: 24, history: [jumped.history[0]] });
    const out = reduce(closed, { type: 'close-focus' });
    expect(out).toMatchObject({ focus: null, panY: 90, history: [] });
    expect(reduce(out, { type: 'close-focus' })).toBe(out);
    expect(reduce({ ...revealed, history: [] }, { type: 'close-focus' }).focus).toBeNull();
    expect(reduce(revealed, { type: 'overview' })).toMatchObject({ focus: null, history: [], selected: null });
    const hidden = reduce({ ...twoAreas, panX: 7 }, { type: 'reveal', id: 'nowhere' });
    expect(hidden).toMatchObject({ selected: 'nowhere', panX: 7, focus: null });
    const narrow = reduce(revealed, { type: 'viewport', width: 400, height: 300 });
    expect(narrow.viewport).toEqual({ width: 400, height: 300 });
    expect(narrow.zoom).toBe(focusMinZoom);
    expect(narrow.panX).toBeCloseTo(400 - 24 - ((blend?.x ?? 0) + span) * focusMinZoom);
    expect(reduce(revealed, { type: 'viewport', width: 900, height: 2000 }).zoom).toBeCloseTo(852 / span);
    expect(reduce(twoAreas, { type: 'viewport', width: 0, height: 300 })).toBe(twoAreas);
    expect(reduce(revealed, { type: 'filter', query: '' }).focus).toBeNull();
    expect(reduce(revealed, { type: 'gaps-only', active: false }).focus).toBeNull();
    const lost = reduce(revealed, { type: 'filter', query: 'account' });
    expect(reduce({ ...lost, focus: { kind: 'entity', id: 'blend' } }, { type: 'viewport', width: 500, height: 500 }).zoom)
      .toBe(fitBox({ x: 0, y: 0, ...contentSize(layoutOf(lost)) }, { width: 500, height: 500 }, 1)
        .zoom);
    expect(reduce({ ...lost, focus: { kind: 'area', area: 'catalog' } }, { type: 'viewport', width: 500, height: 500 }).focus)
      .toEqual({ kind: 'area', area: 'catalog' });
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
    root.fire('pointerup', { target: null });
    expect(root.innerHTML).toContain('data-field-focus="name"');
    expect(root.innerHTML).toContain('data-focus-card="group"');
    root.fire('pointerdown', {
      target: { closest: closest({ '[data-drag]': 'account', '[data-card-relation]': 'group' }) },
    });
    root.fire('pointerup', { target: null });
    expect(root.innerHTML).toContain('data-detail-entity="group"');
    expect(root.innerHTML).not.toContain('data-dragging="true"');
    const focused = root.innerHTML;
    root.fire('pointerdown', { target: { closest: closest({ '[data-focus-card]': 'group', '[data-surface]': '' }) } });
    root.fire('pointermove', { target: null, movementX: 30, movementY: 0 });
    expect(root.innerHTML).toBe(focused);
    root.fire('pointerdown', { target: { closest: closest({ '[data-surface]': '', '[data-lane]': 'identity' }) } });
    root.fire('pointerup', { target: null });
    expect(root.innerHTML).toContain('aria-current="true">Identidade');
    root.fire('keydown', { key: 'Escape', target: null });
    expect(root.innerHTML).toContain('<strong aria-current="true">group</strong>');
    root.fire('keydown', { key: 'Escape', target: null });
    expect(root.innerHTML).toContain('data-focus-hint');
    root.fire('click', { target: { closest: closest({ '[data-act]': 'close-focus' }) } });
    root.fire('click', { target: { closest: closest({ '[data-act]': 'overview' }) } });
    expect(root.innerHTML).toContain('data-focus-hint');
    root.fire('click', { target: { closest: closest({ '[data-open]': '' }) } });
    expect(root.innerHTML).toContain('data-decisions');
    root.fire('click', { target: { closest: closest({ '[data-act]': 'gaps-only' }) } });
    expect(root.innerHTML).toContain('data-act="gaps-only" aria-pressed="true"');
    expect(root.innerHTML).not.toContain('data-entity="account"');
  });

  it('004/AC-021.1 frames the board in the measured viewport on the first paint', () => {
    const viewport = { clientWidth: 500, clientHeight: 400 };
    const root = Object.assign(harness(), {
      querySelector: (selector: string) => (selector === '[data-viewport]' ? viewport : null),
    });
    bindBoard(root, catalog());
    const framed = root.innerHTML;
    expect(framed).toContain('data-focus-kind="none"');
    expect(framed).not.toContain('translate(24px, 24px) scale(1)');
    root.fire('click', { target: { closest: closest({ '[data-act]': 'zoom-in' }) } });
    expect(root.innerHTML).not.toBe(framed);
    viewport.clientWidth = 0;
    root.fire('click', { target: { closest: closest({ '[data-act]': 'zoom-out' }) } });
    expect(root.innerHTML).toContain('data-focus-kind="none"');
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

  it('004/AC-021.1 closes the focus with Escape from anywhere on the page', () => {
    const root = harness();
    let onKey: (event: { key?: string }) => void = () => undefined;
    bindBoard(root, catalog(), { addEventListener: (_type, listener) => { onKey = listener; } });
    root.fire('click', { target: { closest: closest({ '[data-open]': 'group' }) } });
    root.fire('keydown', { key: 'Escape', target: null });
    expect(root.innerHTML).toContain('data-focus-kind="entity"');
    onKey({ key: 'a' });
    expect(root.innerHTML).toContain('data-focus-kind="entity"');
    onKey({ key: 'Escape' });
    expect(root.innerHTML).toContain('data-focus-kind="none"');
  });

  it('004/AC-022.1 zooms the wheel around the pointer', () => {
    const start = {
      ...initialState(catalog()), panX: 40, panY: 30, zoom: 0.5,
    };
    const zoomed = reduce(start, {
      type: 'zoom-at', factor: 2, x: 140, y: 230,
    });
    expect(zoomed.zoom).toBe(1);
    expect((140 - zoomed.panX) / zoomed.zoom).toBeCloseTo((140 - start.panX) / start.zoom);
    expect((230 - zoomed.panY) / zoomed.zoom).toBeCloseTo((230 - start.panY) / start.zoom);
    const viewport = {
      clientWidth: 800, clientHeight: 600, getBoundingClientRect: () => ({ left: 100, top: 50 }),
    };
    const root = Object.assign(harness(), {
      querySelector: (selector: string) => (selector === '[data-viewport]' ? viewport : null),
    });
    bindBoard(root, catalog());
    const pan = (): string => /translate\([^)]*\)/u.exec(root.innerHTML)?.[0] ?? '';
    const before = pan();
    const board = { closest: closest({ '[data-viewport]': '' }) };
    root.fire('wheel', {
      target: board, deltaY: -100, clientX: 500, clientY: 350,
    });
    expect(pan()).not.toBe(before);
    const pixels = scaleOf(root.innerHTML);
    root.fire('wheel', { target: board, deltaY: -3, deltaMode: 1 });
    expect(scaleOf(root.innerHTML)).toBeGreaterThan(pixels * 1.1);
    const lines = scaleOf(root.innerHTML);
    root.fire('wheel', { target: board, deltaY: 1, deltaMode: 7 });
    expect(scaleOf(root.innerHTML)).toBeLessThan(lines);
  });

  it('004/AC-022.1 glides between views and follows the hand on pan, drag, and wheel', () => {
    const moves: { on: string; frames: Record<string, string | number>[] }[] = [];
    const node = (on: string) => ({
      animate: (frames: Record<string, string | number>[]) => {
        moves.push({ on, frames });
      },
    });
    const root = Object.assign(harness(), {
      querySelector: (selector: string) => (selector === '[data-surface]' || selector === '[data-focus-card]'
        ? node(selector) : null),
    });
    bindBoard(root, catalog());
    expect(moves).toHaveLength(0);
    root.fire('click', { target: { closest: closest({ '[data-open]': 'group' }) } });
    expect(moves.map((move) => move.on)).toEqual(['[data-surface]', '[data-focus-card]']);
    expect(moves[0]?.frames[1]?.transform).toMatch(/^translate\(/u);
    expect(moves[1]?.frames[0]?.opacity).toBe(0);
    moves.length = 0;
    root.fire('click', { target: { closest: closest({ '[data-pick-field]': 'name' }) } });
    expect(moves.filter((move) => move.on === '[data-focus-card]')).toHaveLength(0);
    moves.length = 0;
    const board = { closest: closest({ '[data-viewport]': '' }) };
    const before = /translate\([^)]*\)/u.exec(root.innerHTML)?.[0];
    root.fire('wheel', { target: board, deltaX: 10 });
    expect(/translate\([^)]*\)/u.exec(root.innerHTML)?.[0]).not.toBe(before);
    root.fire('wheel', { target: board, deltaX: 0, deltaY: 0 });
    root.fire('wheel', { target: board, deltaX: 5, ctrlKey: true });
    root.fire('pointerdown', { target: { closest: closest({ '[data-surface]': '' }) } });
    root.fire('pointermove', { target: null, movementX: 20, movementY: 0 });
    root.fire('pointerup', { target: null });
    expect(moves).toHaveLength(0);
    const host = globalThis as { matchMedia?: (query: string) => { matches: boolean } };
    host.matchMedia = () => ({ matches: true });
    try {
      root.fire('click', { target: { closest: closest({ '[data-act]': 'overview' }) } });
      expect(moves).toHaveLength(0);
    } finally {
      delete host.matchMedia;
    }
    root.fire('click', { target: { closest: closest({ '[data-open]': 'group' }) } });
    expect(moves.map((move) => move.on)).toContain('[data-surface]');
  });

  it('binds pointer, wheel, and filter events to the board', () => {
    const root = harness();
    bindBoard(root, catalog());
    const before = root.innerHTML;
    root.fire('pointermove', { target: null, movementX: 4, movementY: 4 });
    expect(root.innerHTML).toBe(before);
    root.fire('pointerdown', { target: { closest: closest({ '[data-drag]': 'account' }) } });
    expect(root.innerHTML).toBe(before);
    root.fire('pointermove', { target: null });
    expect(root.innerHTML).toBe(before);
    root.fire('pointermove', { target: null, movementX: 3, movementY: 0 });
    expect(root.innerHTML).not.toContain('data-dragging="true"');
    root.fire('pointermove', { target: null, movementX: 10, movementY: 0 });
    expect(root.innerHTML).toContain('data-dragging="true"');
    const dragged = root.innerHTML;
    root.fire('pointerup', { target: null });
    expect(root.innerHTML).not.toContain('data-dragging="true"');
    expect(root.innerHTML).not.toContain('data-selected="true"');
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
    const wheeled = scaleOf(root.innerHTML);
    expect(wheeled).toBeLessThan(scale);
    root.fire('wheel', { target: board, deltaY: 12, ctrlKey: true });
    expect(scaleOf(root.innerHTML)).toBeLessThan(wheeled);
    root.fire('wheel', { target: board, deltaY: -12, metaKey: true });
    root.fire('input', { target: { value: 'missing-xyz' } });
    expect(root.innerHTML).toContain('data-empty');
    root.fire('input', { target: null });
    expect(root.innerHTML).toContain('data-entity="account"');
    root.fire('click', { target: { closest: closest({ '[data-act]': 'zoom-in' }) } });
    root.fire('click', { target: { closest: closest({ '[data-act]': 'zoom-out' }) } });
    root.fire('click', { target: { closest: closest({ '[data-act]': 'overview' }) } });
    root.fire('click', { target: { closest: closest({ '[data-jump]': 'identity' }) } });
    expect(root.innerHTML).toContain('data-focus-kind="area"');
    root.fire('click', { target: { closest: closest({ '[data-jump]': 'nope' }) } });
    root.fire('click', {
      target: { closest: closest({ '[data-act]': 'nope', '[data-entity]': 'account' }) },
    });
    expect(root.innerHTML).toContain('data-selected="true"');
    const locked = root.innerHTML;
    root.fire('click', { target: null });
    expect(root.innerHTML).toBe(locked);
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
