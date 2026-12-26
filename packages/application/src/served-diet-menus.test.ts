import { describe, expect, it } from 'bun:test';
import ServedDietMenus from './served-diet-menus';

const menu = (dayKind: string, occasion: string, calories: number | null) => ({
  dayKind, occasion, recipe: { calories },
});

describe('ServedDietMenus (029/FR-042)', () => {
  it('judges each day alone and keeps the order of the full one', async () => {
    const stored = [
      menu('rest', 'breakfast', 500), menu('training', 'breakfast', 200),
      menu('rest', 'meal', 700), menu('training', 'meal', 179),
    ];
    const asked: string[][] = [];
    const served = new ServedDietMenus({
      menus: async (memberId: string, diet: string) => {
        asked.push([memberId, diet]);
        return stored;
      },
    });
    expect(await served.of('member', 'atkins')).toEqual([stored[0]!, stored[2]!]);
    expect(asked).toEqual([['member', 'atkins']]);
  });

  it('serves nothing when the diet has no menu', async () => {
    expect(await new ServedDietMenus({ menus: async () => [] }).of('member', 'dash')).toEqual([]);
  });
});
