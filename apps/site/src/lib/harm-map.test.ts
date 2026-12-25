import { describe, expect, it } from 'bun:test';
import type { Signal } from './compound-scenes';
import { chainOf, sidesOf, stacksWith } from './harm-map';

const signal = (key: string, change: Partial<Signal> = {}): Signal => ({
  key,
  label: key.toUpperCase(),
  says: '',
  place: null,
  items: [],
  causes: [],
  sources: [],
  limits: [],
  care: null,
  drivers: [],
  leads: [],
  recorded: false,
  ...change,
} as Signal);
const place = (x: number, y: number): Signal['place'] => ({
  slug: `p${y}`, name: 'Lugar', system: null, reach: null, x, y, z: 0, concepts: ['FMA1'],
}) as Signal['place'];
const entry = (slug: string, via = '') => ({ slug, name: slug, via } as Signal['items'][number]);
const link = (key: string) => ({
  key, label: key.toUpperCase(), statement: 'x', sourceTitle: 'x', sourceUrl: 'https://example.test',
});

describe('the map of harm control (005/FR-037)', () => {
  it('puts each name on the side of its point, from the head to the feet', () => {
    const { left, right } = sidesOf([
      signal('a', { place: place(0.129, -1.432) }), signal('b', { place: place(-0.406, 0.285) }), signal('c', { place: place(-0.001, 1.508) }),
      signal('d', { place: place(0.346, 0.956) }), signal('sem ponto'),
    ]);
    expect(right).toEqual([3, 0]);
    // The middle and the name without a point go where there is room.
    expect(left).toEqual([2, 1, 4]);
    expect(sidesOf([])).toEqual({ left: [], right: [] });
  });

  it('joins an item to the driver it acts on, and the others to the collateral', () => {
    const signals = [
      signal('dht', { place: place(-0.001, 1.621) }),
      signal('virilizacao', {
        place: place(-0.001, 1.204),
        drivers: [link('dht'), link('ausente')],
        items: [entry('spironolactone'), entry('serenoa', 'DHT'), entry('outro', 'AUSENTE')],
        causes: [{ slug: 'testosterone', name: 'Testosterone' } as Signal['causes'][number]],
      }),
    ];
    const { causes, drivers, items } = chainOf(signals, 1);
    expect(items.map(({ id, to }) => [id, to])).toEqual([
      ['item-spironolactone', 1], ['item-serenoa', 0], ['item-outro', 1],
    ]);
    expect(drivers.map(({ id, to }) => [id, to])).toEqual([['via-dht', 0]]);
    expect(causes.map(({ id, to }) => [id, to])).toEqual([['causa-testosterone', 1]]);
  });

  it('finds the stacks that hold an item', () => {
    const stacks = [
      { slug: 'um', name: 'Um', memberSlugs: ['serenoa'] }, { slug: 'dois', name: 'Dois', memberSlugs: ['x'] },
    ];
    expect(stacksWith([entry('serenoa')], stacks)).toEqual([{ slug: 'um', name: 'Um' }]);
    expect(stacksWith([], stacks)).toEqual([]);
  });
});
