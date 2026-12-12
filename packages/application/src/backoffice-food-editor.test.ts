import {
  DiaryAccessPolicy, Food, FoodImporter, type FoodProps, type NutrientEstimateRecord,
} from '@x-nurse/domain';
import { describe, expect, it } from 'bun:test';

import BackofficeFoodEditor, { type BackofficeFoodStore } from './backoffice-food-editor';

function makeFood(patch: Partial<FoodProps>): Food {
  return new Food({
    id: 'food-1',
    namePt: 'Arroz branco',
    nameEn: 'White rice',
    category: 'Grãos',
    retired: false,
    flags: ['calorie-mismatch'],
    servingUnit: 'g',
    servingSizeGrams: 100,
    servingMarkedDefault: true,
    snapshotServingUnit: null,
    snapshotServingSizeGrams: null,
    confirmedFields: [],
    snapshot: { calories: 500, protein: 2.7, iron: -2 },
    working: { calories: 500, protein: 2.7, iron: null },
    ...patch,
  });
}

type MemoryStore = BackofficeFoodStore & { current(): Food | null };

function memoryStore(initial: Food | null, sourceIds: string[] = []): MemoryStore {
  const state: {
    food: Food | null;
    estimates: NutrientEstimateRecord[];
    sourceIds: string[];
  } = {
    food: initial,
    estimates: [],
    sourceIds,
  };
  return {
    current: () => state.food,
    async findById(id: string) {
      return state.food !== null && state.food.id === id ? state.food : null;
    },
    async save(next: Food) {
      state.food = next;
    },
    async pendingEstimates() {
      return state.estimates.filter((entry) => entry.state === 'pending');
    },
    async saveEstimate(foodId: string, estimate: NutrientEstimateRecord) {
      expect(foodId).toBe('food-1');
      state.estimates = [
        ...state.estimates.filter((entry) => entry.nutrient !== estimate.nutrient),
        estimate,
      ];
    },
    async sourceIds(foodId: string) {
      return foodId === 'food-1' ? state.sourceIds : [];
    },
  };
}

const operator = { kind: 'operator' as const, operatorId: 'op-1' };
const member = { kind: 'customer' as const, accountId: 'acc-1' };

describe('BackofficeFoodEditor (008/FR-012, FR-016, T-029)', () => {
  it('AC-016.1: the editor shows both calorie values; confirming one survives the next import', async () => {
    const store = memoryStore(makeFood({
      snapshot: { calories: 500, protein: 2.7 },
      working: { calories: 400, protein: 2.7 },
    }));
    const editor = new BackofficeFoodEditor(store);
    const view = await editor.provenance(operator, 'food-1');
    expect(view.status).toBe('ok');
    if (view.status !== 'ok') {
      return;
    }
    const calories = view.fields.find((field) => field.field === 'calories');
    expect(calories?.snapshot).toBe(500);
    expect(calories?.working).toBe(400);
    expect(calories?.conflict).toBe(true);
    const confirmed = await editor.confirm(operator, 'food-1', 'calories', 'working');
    expect(confirmed.status).toBe('ok');
    const plan = FoodImporter.plan([{
      sourceId: 'row-1',
      namePt: 'Arroz branco',
      nameEn: 'White rice',
      category: 'Grãos',
      servingUnit: null,
      servingSizeGrams: null,
      nutrients: {
        calories: 130, protein: 2.7, carbohydrate: 28, fat: 0.3,
      },
    }], [{
      ...(store.current()?.props() as FoodProps), key: 'food-1', sourceIds: ['row-1'], aliases: [], gaps: [],
    }]);
    expect(plan.upserts[0]?.working.calories).toBe(400);
    expect(plan.upserts[0]?.snapshot.calories).toBe(130);
  });

  it('confirming the snapshot value makes it the working value', async () => {
    const store = memoryStore(makeFood({}));
    const editor = new BackofficeFoodEditor(store);
    const result = await editor.confirm(operator, 'food-1', 'calories', 'snapshot');
    expect(result.status).toBe('ok');
    expect(store.current()?.workingValue('calories')).toBe(500);
    expect(store.current()?.isConfirmed('calories')).toBe(true);
  });

  it('an operator submits and accepts an estimate; a customer is denied everywhere', async () => {
    const store = memoryStore(makeFood({
      snapshot: {
        calories: 130, protein: 2.7, carbohydrate: 28, fat: 0.3, vitaminB9: null,
      },
      working: {
        calories: 130, protein: 2.7, carbohydrate: 28, fat: 0.3, vitaminB9: null,
      },
    }));
    const editor = new BackofficeFoodEditor(store);
    expect(await editor.provenance(member, 'food-1')).toEqual({ status: 'denied' });
    expect(await editor.confirm(member, 'food-1', 'calories', 'working')).toEqual({ status: 'denied' });
    const submitted = await editor.submitEstimate(operator, 'food-1', {
      nutrient: 'vitaminB9', value: 63, minimum: 50, maximum: 80,
    });
    expect(submitted.status).toBe('ok');
    expect(store.current()?.workingValue('vitaminB9')).toBeNull();
    const accepted = await editor.acceptEstimate(operator, 'food-1', 'vitaminB9');
    expect(accepted.status).toBe('ok');
    expect(store.current()?.workingValue('vitaminB9')).toBe(63);
    const refused = await editor.submitEstimate(operator, 'food-1', {
      nutrient: 'vitaminB9', value: 90, minimum: 50, maximum: 80,
    });
    expect(refused.status).toBe('refused');
    const missing = await editor.provenance(operator, 'gone');
    expect(missing.status).toBe('not_found');
  });

  it('AC-016.2: the catalog editor role cannot open a member diary', () => {
    expect(DiaryAccessPolicy.canReadDiary({ kind: 'operator' }, {
      memberId: 'member-1', hasAccount: true, shareWithOwner: true,
    })).toBe(false);
  });

  it('the provenance view flags gaps and import flags', async () => {
    const store = memoryStore(makeFood({}));
    const view = await new BackofficeFoodEditor(store).provenance(operator, 'food-1');
    if (view.status !== 'ok') {
      throw new Error('not ok');
    }
    expect(view.flags).toContain('calorie-mismatch');
    const iron = view.fields.find((field) => field.field === 'iron');
    expect(iron?.gap).toBe(true);
    expect(iron?.snapshot).toBe(-2);
    expect(iron?.working).toBeNull();
  });

  it('the provenance origin is real evidence: manual without source ids, imported with them (XNU-123)', async () => {
    const manual = await new BackofficeFoodEditor(memoryStore(makeFood({})))
      .provenance(operator, 'food-1');
    expect(manual).toMatchObject({ status: 'ok', origin: 'manual' });

    const imported = await new BackofficeFoodEditor(
      memoryStore(makeFood({}), ['row-7']),
    ).provenance(operator, 'food-1');
    expect(imported).toMatchObject({ status: 'ok', origin: 'imported' });
  });

  it('estimate writes on a missing food or without a pending estimate are not found', async () => {
    const empty = new BackofficeFoodEditor(memoryStore(null));
    expect(await empty.submitEstimate(operator, 'gone', {
      nutrient: 'vitaminB9', value: 63, minimum: 50, maximum: 80,
    })).toEqual({ status: 'not_found' });
    expect(await empty.acceptEstimate(operator, 'gone', 'vitaminB9')).toEqual({ status: 'not_found' });
    const editor = new BackofficeFoodEditor(memoryStore(makeFood({})));
    expect(await editor.acceptEstimate(operator, 'food-1', 'vitaminB9'))
      .toEqual({ status: 'not_found' });
    expect(await editor.acceptEstimate(member, 'food-1', 'vitaminB9'))
      .toEqual({ status: 'denied' });
  });
});
