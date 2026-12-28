import { describe, expect, it } from 'bun:test';
import type { Signal } from './compound-scenes';
import {
  chainOf, effectsIn, inSentence, placeIn, pointsOf, sidesOf, stacksWith,
} from './harm-map';

const signal = (key: string, change: Partial<Signal> = {}): Signal => ({
  key,
  label: key.toUpperCase(),
  says: '',
  place: null,
  items: [],
  causes: [],
  effects: [],
  sources: [],
  limits: [],
  care: null,
  drivers: [],
  leads: [],
  recorded: false,
  ...change,
} as Signal);
const place = (x: number, y: number): Signal['place'] => ({
  slug: `p${y}`,
  name: 'Lugar',
  system: null,
  men: {
    x, y, z: 0, concepts: ['FMA1'],
  },
  women: null,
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
    ], 'men');
    expect(right).toEqual([3, 0]);
    // The middle and the name without a point go where there is room.
    expect(left).toEqual([2, 1, 4]);
    expect(sidesOf([], 'men')).toEqual({ left: [], right: [] });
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

  it('shows where a collateral acts in men or in women (023/AC-022.1, AC-022.2)', () => {
    const effect = (sex: 'men' | 'women' | 'both', y: number) => ({
      sex, place: place(0, y)!, what: `${sex} ${y}`, how: 'x', look: null, sourceTitle: 'x', sourceUrl: 'https://example.test',
    });
    const read = (effects: Signal['effects'], sex: 'men' | 'women' | null = null) => {
      const found = effectsIn({ effects }, sex);
      return [found.sex, found.only, found.effects.map(({ what }) => what)];
    };
    const dht = [effect('men', 1), effect('women', 2), effect('both', 3)];
    expect(read(dht)).toEqual(['men', null, ['men 1', 'both 3']]);
    expect(read(dht, 'women')).toEqual(['women', null, ['women 2', 'both 3']]);
    // A collateral of one sex has no choice, and one that acts the same in both has none either.
    expect(read([effect('women', 1)], 'men')).toEqual(['women', 'women', ['women 1']]);
    expect(read([effect('men', 1)])).toEqual(['men', 'men', ['men 1']]);
    expect(read([effect('both', 1)])).toEqual(['men', 'both', ['both 1']]);
    // What acts in women and in both still has a choice, and opens with women.
    expect(read([effect('women', 1), effect('both', 2)])).toEqual(['women', null, ['women 1', 'both 2']]);
    expect(read([])).toEqual(['men', 'both', []]);
    // A place of an effect that is no collateral of its own comes after all of them, once.
    const points = pointsOf([
      signal('a', { place: place(0, 1), effects: dht }), signal('b', { effects: [effect('men', 2)] }),
    ]);
    expect(points.map((point) => point?.slug)).toEqual(['p1', undefined, 'p2', 'p3']);
  });

  it('stands for a collateral with a place that the body of that sex has (023/FR-022)', () => {
    const womb = {
      ...place(0, 0)!, slug: 'utero', men: null, women: { x: 0, y: 0, z: 0 },
    };
    const testis = place(0, -1)!;
    const acting = (sex: 'men' | 'women' | 'both') => ({
      sex, place: womb, what: 'x', how: 'x', look: null, sourceTitle: 'x', sourceUrl: 'https://example.test',
    });
    const axis = { place: testis, effects: [acting('women')] };
    expect(placeIn(axis, 'men')?.slug).toBe('p-1');
    expect(placeIn(axis, 'women')?.slug).toBe('utero');
    // An organ of men alone has no point on the body of a woman, and an effect in men gives none.
    expect(placeIn({ place: testis, effects: [] }, 'women')).toBeNull();
    expect(placeIn({ place: testis, effects: [acting('men')] }, 'women')).toBeNull();
    expect(placeIn({ place: null, effects: [acting('women')] }, 'men')).toBeNull();
  });

  it('finds the stacks that hold an item', () => {
    const stacks = [
      { slug: 'um', name: 'Um', memberSlugs: ['serenoa'] }, { slug: 'dois', name: 'Dois', memberSlugs: ['x'] },
    ];
    expect(stacksWith([entry('serenoa')], stacks)).toEqual([{ slug: 'um', name: 'Um' }]);
    expect(stacksWith([], stacks)).toEqual([]);
  });
});

describe('a stored label inside a sentence (005/FR-037)', () => {
  it('lowers the first letter only, and keeps any acronym', () => {
    expect(['Queda de cabelo', 'DHT', 'Queda do HDL', 'PSA alto', 'Órgãos', ''].map((label) => inSentence(label)))
      .toEqual(['queda de cabelo', 'DHT', 'queda do HDL', 'PSA alto', 'órgãos', '']);
  });
});
