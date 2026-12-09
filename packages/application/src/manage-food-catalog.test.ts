import { Food, type FoodProps } from '@x-nurse/domain';
import { describe, expect, it } from 'vitest';

import ManageFoodCatalog, { type FoodCatalogStore, type FoodDraft } from './manage-food-catalog';

function draft(): FoodDraft {
  return {
    namePt: 'Peito de frango',
    nameEn: 'Chicken breast',
    category: 'Carnes',
    servingUnit: 'g',
    servingSizeGrams: 100,
    nutrients: {
      calories: 165, protein: 31, carbohydrate: 0, fat: 3.6,
    },
  };
}

function memoryStore(): FoodCatalogStore & { foods: Map<string, Food> } {
  const foods = new Map<string, Food>();
  const issued = ['food-1', 'food-2'];
  return {
    foods,
    nextId() {
      const id = issued.shift();
      if (!id) {
        throw new Error('no id left');
      }
      return id;
    },
    async save(food: Food) {
      foods.set(food.id, food);
    },
    async findById(id: string) {
      return foods.get(id) ?? null;
    },
  };
}

const operator = { kind: 'operator' as const, operatorId: 'op-1' };
const member = { kind: 'customer' as const, accountId: 'acc-1' };

describe('ManageFoodCatalog (008/FR-013, T-023)', () => {
  it('AC-013.1: a signed-in member cannot create a shared food', async () => {
    const store = memoryStore();
    const result = await new ManageFoodCatalog(store).create(member, draft());
    expect(result).toEqual({ status: 'denied' });
    expect(store.foods.size).toBe(0);
  });

  it('an operator creates, edits, and retires a shared food', async () => {
    const store = memoryStore();
    const catalog = new ManageFoodCatalog(store);
    const created = await catalog.create(operator, draft());
    expect(created.status).toBe('ok');
    const food = created.status === 'ok' ? created.food : null;
    expect(food?.workingValue('protein')).toBe(31);
    expect(food?.category).toBe('Carnes');
    // A manual creation is not an import: the snapshot of 008/FR-011 stays empty
    // and the provenance screen has no imported numbers to show (XNU-123).
    expect(food?.snapshotValue('calories')).toBeNull();
    expect(food?.snapshot()).toEqual({});
    const edited = await catalog.edit(operator, food?.id ?? '', { nameEn: 'Chicken breast, raw' });
    expect(edited.status).toBe('ok');
    expect(store.foods.get(food?.id ?? '')?.nameEn).toBe('Chicken breast, raw');
    const retired = await catalog.retire(operator, food?.id ?? '');
    expect(retired.status).toBe('ok');
    expect(store.foods.get(food?.id ?? '')?.retired).toBe(true);
  });

  it('a member cannot edit or retire either, and a missing food is not found', async () => {
    const store = memoryStore();
    const catalog = new ManageFoodCatalog(store);
    const created = await catalog.create(operator, draft());
    const id = created.status === 'ok' ? created.food.id : '';
    expect(await catalog.edit(member, id, { nameEn: 'x' })).toEqual({ status: 'denied' });
    expect(await catalog.retire(member, id)).toEqual({ status: 'denied' });
    expect(await catalog.edit(operator, 'gone', { nameEn: 'x' })).toEqual({ status: 'not_found' });
    expect(await catalog.retire(operator, 'gone')).toEqual({ status: 'not_found' });
  });

  it('XNU-117 the operator accepts a calorie correction and the snapshot stays', async () => {
    const store = memoryStore();
    const catalog = new ManageFoodCatalog(store);
    const created = await catalog.create(operator, {
      ...draft(),
      nutrients: {
        calories: 10, protein: 20, carbohydrate: 0, fat: 0,
      },
    });
    if (created.status !== 'ok') {
      throw new Error('expected a food');
    }
    const { id } = created.food;
    const flagged = new Food({ ...created.food.props(), flags: ['calorie-mismatch'] });
    await store.save(flagged);
    expect(await catalog.acceptCalories(member, id, 80)).toEqual({ status: 'denied' });
    const accepted = await catalog.acceptCalories(operator, id, 80);
    expect(accepted.status).toBe('ok');
    const saved = store.foods.get(id);
    expect(saved?.workingValue('calories')).toBe(80);
    // A manual creation is not an import: the snapshot of 008/FR-011 stays empty
    // and the correction only moves the working value (XNU-123).
    expect(saved?.snapshotValue('calories')).toBeNull();
    expect(saved?.snapshot()).toEqual({});
    expect(saved?.flags).toContain('calorie-mismatch');
    expect(saved?.isConfirmed('calories')).toBe(true);
    expect(await catalog.acceptCalories(operator, id, -1)).toMatchObject({ status: 'refused' });
    expect(await catalog.acceptCalories(operator, 'gone', 80)).toEqual({ status: 'not_found' });
    const productId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    expect(await catalog.setCatalogProduct(member, id, productId)).toEqual({ status: 'denied' });
    expect(await catalog.setCatalogProduct(operator, id, 'not-a-uuid')).toMatchObject({
      status: 'refused', reason: 'product-invalid',
    });
    expect(await catalog.setCatalogProduct(operator, 'gone', productId)).toEqual({ status: 'not_found' });
    const linked = await catalog.setCatalogProduct(operator, id, productId);
    expect(linked.status).toBe('ok');
    if (linked.status === 'ok') {
      expect(linked.food.catalogProductId).toBe(productId);
    }
    const cleared = await catalog.setCatalogProduct(operator, id, null);
    expect(cleared.status).toBe('ok');
    if (cleared.status === 'ok') {
      expect(cleared.food.catalogProductId).toBeNull();
    }
  });

  it('a created food keeps the FR-001 shape: no invented nutrient, zero and null kept', async () => {
    const store = memoryStore();
    const created = await new ManageFoodCatalog(store).create(operator, {
      ...draft(),
      nutrients: { calories: 165, vitaminC: 0, iron: null },
    });
    const food = created.status === 'ok' ? created.food : null;
    expect(food?.workingValue('vitaminC')).toBe(0);
    expect(food?.workingValue('iron')).toBeNull();
    const bad = await new ManageFoodCatalog(memoryStore()).create(operator, {
      ...draft(),
      nutrients: { calories: 165, vitaminB7: 1 } as FoodProps['working'],
    });
    expect(bad.status).toBe('refused');
  });
});
