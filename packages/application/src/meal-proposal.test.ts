import { describe, expect, it } from 'bun:test';
import { Food, OwnFood } from '@x-nurse/domain';
import MealProposal, { type SeenFood } from './meal-proposal';

const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xdb, 0, 3, 1, 0xff, 0xda, 0, 2, 7, 0xff, 0xd9]);

const food = (id: string, namePt: string) => new Food({
  id,
  namePt,
  nameEn: null,
  category: 'Grãos',
  retired: false,
  flags: [],
  servingUnit: 'g',
  servingSizeGrams: 100,
  servingMarkedDefault: true,
  snapshotServingUnit: 'g',
  snapshotServingSizeGrams: 100,
  confirmedFields: [],
  snapshot: { calories: 100 },
  working: { calories: 100 },
});
const catalog = [food('rice', 'Arroz branco cozido'), food('beans', 'Feijão')];
const bar = new OwnFood({
  id: 'bar',
  name: 'Barra',
  brand: null,
  portionGrams: 40,
  per100: { calories: 400 },
  barcode: null,
  labelSavedAt: new Date(0),
});

const rig = (seen: readonly SeenFood[] | Error | null, use: 'taken' | 'limit' | 'not_accepted' = 'taken') => {
  const calls: string[] = [];
  const meals = new MealProposal({
    reader: seen === null ? null : {
      read: async (photo) => {
        calls.push(`read ${photo.length}`);
        if (seen instanceof Error) {
          throw seen;
        }
        return seen;
      },
    },
    store: {
      read: async () => ({ accepted: true, used: 12 }),
      setAccepted: async (_, accepted) => { calls.push(`accepted ${accepted}`); },
      take: async (_, day, limit) => {
        calls.push(`take ${day} ${limit}`);
        return use;
      },
    },
    shelf: { ownFoods: async () => [bar] },
    catalog: {
      search: async (query) => catalog.filter(({ namePt }) => (
        namePt!.toLowerCase().includes(query.toLowerCase())
      )),
    },
  });
  return { meals, calls };
};
const see = (name: string, grams: number | null = 100, confident = true): SeenFood => (
  { name, grams, confident }
);
const propose = async (seen: readonly SeenFood[]) => {
  const result = await rig(seen).meals.propose('m', '2026-12-19', jpeg);
  if (result.status !== 'ok') {
    throw new Error(result.status);
  }
  return result.foods.map(({
    name, food: match, grams, confident,
  }) => (
    [name, match?.ownFoodId ?? match?.foodId ?? null, grams, confident]
  ));
};

describe('MealProposal (021, delivery 2)', () => {
  it('matches own foods and the catalog, and leaves an unknown name to search (AC-010.1)', async () => {
    expect(await propose([see('barra'), see('FEIJÃO'), see('Arroz branco'), see('Jiló'), see('Feijão', 5, false)]))
      .toEqual([
        ['barra', 'bar', 100, true],
        ['Feijão', 'beans', 105, false],
        // The first result of the search is a guess, so the member checks it.
        ['Arroz branco', 'rice', 100, false],
        ['Jiló', null, 100, false],
      ]);
  });

  it('keeps only plausible grams, and 10 foods at most (FR-010, FR-011)', async () => {
    expect((await propose([
      see('barra', 0), see('feijão', 2_001), see('arroz branco', 80.4), see('zz', null),
    ])).map(([, , grams]) => grams)).toEqual([null, null, 80, null]);
    expect((await propose([see('barra', 50), see('Barra', null)]))[0]![2]).toBeNull();
    expect((await propose([see('barra', 1_500), see('Barra', 900)]))[0]![2]).toBeNull();
    expect(await propose(Array.from({ length: 12 }, (_, index) => see(`x${index}`)))).toHaveLength(10);
  });

  it('never calls the reader without the notice, above the limit, or with another file', async () => {
    const answers = await Promise.all((['not_accepted', 'limit'] as const).map(async (use) => {
      const { meals, calls } = rig([], use);
      return [(await meals.propose('m', '2026-12-19', jpeg)).status, calls];
    }));
    expect(answers).toEqual([
      ['not_accepted', ['take 2026-12-19 10']], ['limit', ['take 2026-12-19 10']],
    ]);
    const { meals, calls } = rig([]);
    expect(await meals.propose('m', '2026-12-19', Buffer.from('no'))).toEqual({ status: 'photo_invalid' });
    expect(calls).toEqual([]);
  });

  it('says unavailable when the reader is missing or fails, and invents nothing (AC-015.2)', async () => {
    const off = rig(null);
    expect(await off.meals.propose('m', '2026-12-19', jpeg)).toEqual({ status: 'unavailable' });
    expect(off.calls).toEqual([]);
    expect(await off.meals.access('m', '2026-12-19')).toEqual({ available: false, accepted: true, left: 0 });
    expect(await rig(new Error('down')).meals.propose('m', '2026-12-19', jpeg))
      .toEqual({ status: 'unavailable' });
    await off.meals.setAccepted('m', false);
    expect(off.calls).toEqual(['accepted false']);
  });
});
