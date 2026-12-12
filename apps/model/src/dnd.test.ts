import { describe, expect, it } from 'bun:test';

import {
  bindBoard, type BoardEvent, type BoardRoot, type KeySource, type LiveNode,
} from './attach';
import {
  initialState, nearestFree, placeAllowed, reduce,
} from './board';
import type { Catalog, EntitySchema } from './types';

function entity(id: string): EntitySchema {
  return {
    $id: `https://x-nurse.local/schemas/${id}.schema.json`,
    title: id,
    description: `${id} entity`,
    type: 'object',
    properties: {
      name: { type: 'string', 'x-field': { obligation: 'required', persistence: 'stored', rule: 'Name' } },
    },
    required: ['name'],
    'x-entity': { id, source: '001', area: 'identity' },
    'x-relations': id === 'account'
      ? [{
        name: 'group', target: 'group', cardinality: 'exactly-one', rule: 'One group',
      }]
      : [],
  };
}

const catalog: Catalog = { readAt: 't', errors: [], entities: [entity('account'), entity('group')] };

type Fake = LiveNode & {
  attributes: Record<string, string>;
  props: Record<string, string>;
  moves: Record<string, string | number>[][];
};

function fake(attributes: Record<string, string> = {}): Fake {
  const node: Fake = {
    attributes: { ...attributes },
    props: {},
    moves: [],
    textContent: '',
    style: {
      setProperty(name: string, value: string) {
        node.props[name] = value;
      },
    },
    getAttribute: (name) => node.attributes[name] ?? null,
    setAttribute(name, value) {
      node.attributes[name] = value;
    },
    animate(frames) {
      node.moves.push(frames);
    },
  };
  return node;
}

type Listener = (event: BoardEvent) => void;

/** A board root whose live nodes stand in for the DOM the board changes in place. */
function dom() {
  const listeners = new Map<string, Listener[]>();
  const card = fake();
  const other = fake();
  const path = fake({ 'data-from': 'account', 'data-to': 'group', 'data-index': '0' });
  const label = fake({
    'data-from': 'account', 'data-to': 'group', 'data-index': '0', 'data-edge-label': '1',
  });
  const stray = fake({ 'data-from': 'account', 'data-to': 'gone', 'data-index': '0' });
  const surface = fake();
  const screen = fake();
  const level = fake();
  const status = fake();
  const viewport = Object.assign(fake(), {
    clientWidth: 1000,
    clientHeight: 700,
    getBoundingClientRect: () => ({ left: 0, top: 0 }),
  });
  const nodes: Record<string, LiveNode> = {
    'article[data-entity="account"]': card,
    'article[data-entity="group"]': other,
    '[data-surface]': surface,
    '[data-screen]': screen,
    '[data-zoom-level]': level,
    '[data-announce]': status,
    '[data-viewport]': viewport,
  };
  const root: BoardRoot & { fire(type: string, event: BoardEvent): void } = {
    innerHTML: '',
    querySelector: (selector) => nodes[selector] ?? null,
    querySelectorAll: (selector) => (selector.includes('"account"') ? [path, label, stray] : []),
    addEventListener(type, listener) {
      listeners.set(type, [...(listeners.get(type) ?? []), listener]);
    },
    fire(type, event) {
      (listeners.get(type) ?? []).forEach((listener) => listener(event));
    },
  };
  return {
    root, card, path, label, stray, surface, screen, level, status,
  };
}

const onCard = { closest: (selector: string) => (selector === '[data-drag]' ? { getAttribute: () => 'account' } : null) };
const onBoard = {
  closest: (selector: string) => (selector === '[data-surface]' ? { getAttribute: () => null } : null),
};

describe('004/AC-023.1 drag and drop', () => {
  it('places a card only where it does not overlap, and puts every card back on reset', () => {
    const state = initialState(catalog);
    expect(placeAllowed(state, 'account', { dx: 600, dy: 0 })).toBe(true);
    expect(placeAllowed(state, 'account', { dx: 0, dy: 60 })).toBe(false);
    const placed = reduce(state, {
      type: 'place', id: 'account', dx: 600, dy: 0,
    });
    expect(placed.offsets.account).toEqual({ dx: 600, dy: 0 });
    expect(reduce(placed, {
      type: 'place', id: 'account', dx: 0, dy: 60,
    })).toBe(placed);
    expect(reduce(placed, { type: 'reset-layout' }).offsets).toEqual({});
  });

  it('lifts the card, moves it and its curves in place, and drops it where it may rest', () => {
    const view = dom();
    bindBoard(view.root, catalog);
    const painted = view.root.innerHTML;
    view.root.fire('pointerdown', { target: onCard });
    view.root.fire('pointermove', { target: null, movementX: 2, movementY: 0 });
    expect(view.card.attributes['data-dragging']).toBeUndefined();
    view.root.fire('pointermove', {
      target: null, movementX: 300, movementY: 0, clientX: 500, clientY: 300,
    });
    expect(view.card.attributes['data-dragging']).toBe('true');
    expect(view.screen.attributes['data-dnd']).toBe('true');
    expect(view.status.textContent).toContain('em movimento');
    expect(view.card.style?.left).toMatch(/^\d+px$/u);
    expect(view.card.attributes['data-blocked']).toBe('false');
    expect(view.path.attributes.d).toMatch(/^M /u);
    expect(view.label.attributes.x).toMatch(/^\d+$/u);
    expect(view.stray.attributes.d).toBeUndefined();
    expect(view.root.innerHTML).toBe(painted);
    view.root.fire('pointerup', { target: null });
    expect(view.root.innerHTML).toContain('data-act="reset-layout"');
    expect(view.status.textContent).toBe('account movido.');
    expect(view.card.moves).toHaveLength(0);
    view.root.fire('click', { target: { closest: () => null } });
    view.root.fire('click', { target: { closest: (selector: string) => (selector === '[data-act]' ? { getAttribute: () => 'reset-layout' } : null) } });
    expect(view.root.innerHTML).not.toContain('data-act="reset-layout"');
    expect(view.status.textContent).toBe('Cards de volta às suas colunas.');
  });

  it('fits a card dropped on another card into the nearest free place, on every side', () => {
    const view = dom();
    bindBoard(view.root, catalog);
    view.root.fire('pointerdown', { target: onCard });
    view.root.fire('pointermove', { target: null, movementX: 0, movementY: 60 });
    expect(view.card.attributes['data-blocked']).toBe('true');
    view.root.fire('pointerup', { target: null });
    expect(view.status.textContent).toBe('account encaixado no lugar livre mais próximo.');
    expect(view.card.moves[0]?.[0]?.transform).toMatch(/^translate\(-?\d+px, -?\d+px\)$/u);
    expect(view.root.innerHTML).toContain('data-act="reset-layout"');
    const moves: [number, number][] = [[-400, 0], [0, -400], [400, 0], [0, 400]];
    moves.forEach(([dx, dy]) => {
      view.root.fire('pointerdown', { target: onCard });
      view.root.fire('pointermove', { target: null, movementX: dx, movementY: dy });
      view.root.fire('pointerup', { target: null });
      expect(view.status.textContent).toBe('account movido.');
    });
  });

  it('finds the nearest free place, or none within reach', () => {
    const state = initialState(catalog);
    const free = nearestFree(state, 'account', { dx: 0, dy: 60 });
    expect(free).not.toBeNull();
    expect(placeAllowed(state, 'account', free ?? { dx: 0, dy: 60 })).toBe(true);
    expect(nearestFree(state, 'account', { dx: 500, dy: 0 })).toEqual({ dx: 500, dy: 0 });
    expect(nearestFree(state, 'missing', { dx: 0, dy: 0 })).toBeNull();
  });

  it('cancels a drag with Escape or a cancelled pointer, and Escape alone closes the focus', () => {
    let onKey: Parameters<KeySource['addEventListener']>[1] = () => undefined;
    const view = dom();
    bindBoard(view.root, catalog, { addEventListener: (_type, listener) => { onKey = listener; } });
    view.root.fire('pointerdown', { target: onCard });
    view.root.fire('pointermove', { target: null, movementX: 300, movementY: 0 });
    onKey({ key: 'Escape' });
    expect(view.status.textContent).toBe('Movimento de account cancelado.');
    expect(view.card.moves).toHaveLength(1);
    view.root.fire('pointerup', { target: null });
    expect(view.root.innerHTML).not.toContain('data-act="reset-layout"');
    view.root.fire('pointerdown', { target: onCard });
    view.root.fire('pointermove', { target: null, movementX: 300, movementY: 0 });
    view.root.fire('pointercancel', { target: null });
    expect(view.status.textContent).toBe('Movimento de account cancelado.');
    view.root.fire('pointerdown', { target: onCard });
    view.root.fire('pointercancel', { target: null });
    expect(view.root.innerHTML).toContain('data-focus-kind="none"');
    view.root.fire('click', { target: { closest: (selector: string) => (selector === '[data-open]' ? { getAttribute: () => 'group' } : null) } });
    onKey({ key: 'Escape' });
    expect(view.root.innerHTML).toContain('data-focus-kind="none"');
    const plain = dom();
    bindBoard(plain.root, catalog);
    plain.root.fire('pointerdown', { target: onCard });
    plain.root.fire('pointermove', { target: null, movementX: 300, movementY: 0 });
    plain.root.fire('keydown', { key: 'Escape', target: null });
    expect(plain.status.textContent).toBe('Movimento de account cancelado.');
    plain.root.fire('keydown', { key: 'Escape', target: null });
    expect(plain.root.innerHTML).toContain('data-focus-kind="none"');
  });

  it('pushes the board along when the card nears the edge of the view', () => {
    const view = dom();
    bindBoard(view.root, catalog);
    view.root.fire('pointerdown', { target: onCard });
    view.root.fire('pointermove', {
      target: null, movementX: 300, movementY: 0, clientX: 500, clientY: 300,
    });
    const still = view.surface.style?.transform;
    view.root.fire('pointermove', {
      target: null, movementX: 20, movementY: 0, clientX: 990, clientY: 690,
    });
    expect(view.surface.style?.transform).not.toBe(still);
    const pushed = view.surface.style?.transform;
    view.root.fire('pointermove', {
      target: null, movementX: -20, movementY: 0, clientX: 10, clientY: 10,
    });
    expect(view.surface.style?.transform).not.toBe(pushed);
    view.root.fire('pointerup', { target: null });
  });

  it('keeps moving the board, frame by frame, while the card rests at the edge', () => {
    const queue: (() => void)[] = [];
    const host = globalThis as { requestAnimationFrame?: (callback: () => void) => number };
    host.requestAnimationFrame = (callback) => queue.push(callback);
    try {
      const view = dom();
      bindBoard(view.root, catalog);
      view.root.fire('pointerdown', { target: onCard });
      view.root.fire('pointermove', {
        target: null, movementX: 2, movementY: 0, clientX: 990, clientY: 300,
      });
      expect(queue).toHaveLength(0);
      view.root.fire('pointermove', {
        target: null, movementX: 20, movementY: 0, clientX: 990, clientY: 300,
      });
      view.root.fire('pointermove', {
        target: null, movementX: 1, movementY: 0, clientX: 991, clientY: 300,
      });
      expect(queue).toHaveLength(1);
      const seen = new Set<string | undefined>();
      [1, 2, 3].forEach(() => {
        queue.shift()?.();
        seen.add(view.surface.style?.transform);
      });
      expect(seen.size).toBe(3);
      expect(queue).toHaveLength(1);
      view.root.fire('pointermove', {
        target: null, movementX: -400, movementY: 0, clientX: 500, clientY: 300,
      });
      queue.shift()?.();
      expect(queue).toHaveLength(0);
      view.root.fire('pointerup', { target: null });
      view.root.fire('pointermove', {
        target: null, movementX: 5, movementY: 0, clientX: 990, clientY: 300,
      });
      expect(queue).toHaveLength(0);
    } finally {
      delete host.requestAnimationFrame;
    }
  });

  it('frames the whole board with cards moved above or left of its origin', () => {
    const moved = reduce(initialState(catalog), {
      type: 'place', id: 'account', dx: -900, dy: -300,
    });
    const framed = reduce(moved, { type: 'overview' });
    expect(framed.panX).toBeGreaterThan(reduce(initialState(catalog), { type: 'overview' }).panX);
  });

  it('grabs the stage from anywhere in the view, past the content, in every direction', () => {
    const view = dom();
    bindBoard(view.root, catalog);
    const corner = {
      closest: (selector: string) => (selector === '[data-viewport]' ? { getAttribute: () => '' } : null),
    };
    const moves: [number, number][] = [[-40, -40], [40, -40], [40, 40], [-40, 40]];
    moves.forEach(([dx, dy]) => {
      const before = view.surface.style?.transform;
      view.root.fire('pointerdown', { target: corner });
      view.root.fire('pointermove', { target: null, movementX: dx, movementY: dy });
      expect(view.surface.style?.transform).not.toBe(before);
      view.root.fire('pointerup', { target: null });
    });
    expect(view.root.innerHTML).toContain('data-focus-kind="none"');
  });

  it('pans and zooms the board in place, without repainting it', () => {
    const view = dom();
    bindBoard(view.root, catalog);
    const painted = view.root.innerHTML;
    view.root.fire('pointerdown', { target: onBoard });
    const pressed = view.root.innerHTML;
    view.root.fire('pointermove', { target: null, movementX: 30, movementY: 10 });
    expect(view.root.innerHTML).toBe(pressed);
    expect(view.surface.style?.transform).toMatch(/^translate\(/u);
    view.root.fire('pointerup', { target: null });
    expect(view.root.innerHTML).not.toBe(painted);
    const board = { closest: (selector: string) => (selector === '[data-viewport]' ? { getAttribute: () => '' } : null) };
    view.root.fire('wheel', {
      target: board, deltaY: -100, clientX: 300, clientY: 200,
    });
    expect(view.level.textContent).toMatch(/^\d+%$/u);
    expect(view.surface.props['--lens']).toMatch(/^\d\.\d\d$/u);
  });

  it('moves the focused card with the arrow keys, farther with Shift', () => {
    const view = dom();
    bindBoard(view.root, catalog);
    const onAccount = { closest: (selector: string) => (selector === '[data-entity]' ? { getAttribute: () => 'account' } : null) };
    let prevented = 0;
    view.root.fire('keydown', {
      key: 'ArrowRight', shiftKey: true, target: onAccount, preventDefault: () => { prevented += 1; },
    });
    expect(prevented).toBe(1);
    expect(view.status.textContent).toBe('account movido.');
    expect(view.root.innerHTML).toContain('data-act="reset-layout"');
    view.root.fire('keydown', { key: 'ArrowUp', target: onAccount });
    view.root.fire('keydown', { key: 'ArrowUp', target: onAccount });
    view.root.fire('keydown', { key: 'ArrowUp', target: onAccount });
    expect(view.status.textContent).toBe('account não cabe ali.');
    view.root.fire('keydown', { key: 'ArrowLeft', target: { closest: () => null } });
    expect(view.status.textContent).toBe('account não cabe ali.');
  });
});
