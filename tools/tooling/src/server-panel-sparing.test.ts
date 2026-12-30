import { describe, expect, it } from 'bun:test';
import Sparing from '../../../infra/server/panel/sparing.ts';

/** An answer that takes `cost`, and how often it was made. */
function counting(cost: number) {
  const world = { now: 0, made: 0 };
  const sparing = new Sparing<number>(() => world.now);
  const read = () => sparing.read(() => {
    world.now += cost;
    world.made += 1;
    return world.made;
  });
  return { world, read };
}

describe('an answer that costs time (040/NFR-001)', () => {
  it('is made again only after two hundred times its cost', () => {
    const { world, read } = counting(100);
    expect(read()).toBe(1);
    world.now = 20_099;
    expect(read()).toBe(1);
    world.now = 20_100;
    expect(read()).toBe(2);
  });

  it('is always new when it is cheap', () => {
    const { read } = counting(5);
    expect([read(), read(), read()]).toEqual([1, 2, 3]);
  });

  it('is never older than two minutes, and an error keeps nothing', () => {
    const { world, read } = counting(10_000);
    read();
    world.now = 130_000;
    expect(read()).toBe(2);
    const failing = new Sparing<number>(() => 0);
    expect(() => failing.read(() => { throw new Error('no file'); })).toThrow('no file');
    expect(failing.read(() => 7)).toBe(7);
  });
});
