import { describe, expect, it } from 'bun:test';
import HomeKitchen from './home-kitchen';

const dish = (key: string, foods: string[], minutes: number | null = null, name = key) => (
  {
    key, name, minutes, foods,
  }
);

const keys = (dishes: ReturnType<typeof dish>[], ...home: string[]) => (
  HomeKitchen.order(dishes, new Set(home)).map((one) => [one.dish.key, one.missing.length])
);

describe('HomeKitchen (029/FR-030)', () => {
  it('029/AC-030.1 puts first the dish that lacks the fewest foods, and names them', () => {
    const dishes = [dish('salada', ['alface', 'tomate'], 5), dish('omelete', ['ovo', 'queijo'], 9)];
    expect(HomeKitchen.order(dishes, new Set(['ovo'])).map((one) => one.missing))
      .toEqual([['queijo'], ['alface', 'tomate']]);
    // The last missing food puts the dish first, although it takes longer.
    expect(keys(dishes, 'ovo', 'queijo')).toEqual([['omelete', 0], ['salada', 2]]);
  });

  it('029/FR-030 orders equal dishes by time, with an unknown time last, then by name', () => {
    expect(keys([
      dish('b', ['x']), dish('d', ['x'], 20), dish('c', ['x'], 0), dish('a', ['x']),
    ])).toEqual([['c', 1], ['d', 1], ['a', 1], ['b', 1]]);
    expect(keys([dish('2', ['x'], 5, 'Água'), dish('1', ['x'], 5, 'Água'), dish('3', ['x'], 5, 'Abacate')]))
      .toEqual([['3', 1], ['1', 1], ['2', 1]]);
  });

  it('029/FR-030 counts a food that comes twice once, and changes nothing it was given', () => {
    const dishes = [dish('bolo', ['ovo', 'ovo', 'leite']), dish('ovo', ['ovo'])];
    const before = structuredClone(dishes);
    expect(keys(dishes)).toEqual([['ovo', 1], ['bolo', 2]]);
    expect(HomeKitchen.usage(dishes)).toEqual([
      { food: 'ovo', dishes: 2 }, { food: 'leite', dishes: 1 },
    ]);
    expect(dishes).toEqual(before);
    expect(HomeKitchen.order([], new Set())).toEqual([]);
    expect(HomeKitchen.usage([])).toEqual([]);
  });
});
