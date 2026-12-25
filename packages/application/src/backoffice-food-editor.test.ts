import {
  DiaryAccessPolicy, Food, FoodImporter, type AuditRow, type FoodProps,
  type NutrientEstimateRecord,
} from '@x-nurse/domain';
import { describe, expect, it } from 'bun:test';

import BackofficeFoodEditor, {
  type BackofficeFoodStore, type FoodEditorPorts,
} from './backoffice-food-editor';
import type { OperatorContext } from './catalog-editor';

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
    async glycemicOptions() { return []; },
    async confirmGlycemic() { return false; },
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
    async publishedSources(foodId: string) {
      return foodId === 'food-1' ? [
        {
          field: 'protein',
          value: 2.7,
          source: 'USDA FoodData Central, SR Legacy, April 2018',
          reference: 'FDC 172224: Cheese, white, queso blanco',
          closest: true,
          note: 'no coalho row',
        },
        {
          field: 'calories',
          value: 480,
          source: 'USDA FoodData Central, SR Legacy, April 2018',
          reference: 'FDC 1: other',
          closest: false,
          note: null,
        },
      ] : [];
    },
  };
}

function ports(audit: AuditRow[]): FoodEditorPorts {
  return {
    saveAudit: async (row) => {
      audit.push(row);
    },
    clock: { now: () => new Date('2026-12-15T12:00:00Z') },
  };
}

function editor(store: MemoryStore, audit: AuditRow[] = []): BackofficeFoodEditor {
  return new BackofficeFoodEditor(store, ports(audit));
}

const operator = { kind: 'operator' as const, operatorId: 'op-1' };
const member = { kind: 'customer' as const, accountId: 'acc-1' };

const catalogEditor: OperatorContext = {
  operatorId: 'op-1',
  roles: ['catalog editor'],
  origin: '127.0.0.1 test',
};

describe('BackofficeFoodEditor (008/FR-012, FR-016, T-029)', () => {
  it('AC-016.1: the editor shows both calorie values; confirming one survives the next import', async () => {
    const store = memoryStore(makeFood({
      snapshot: { calories: 500, protein: 2.7 },
      working: { calories: 400, protein: 2.7 },
    }));
    const useCase = editor(store);
    const view = await useCase.provenance(operator, 'food-1');
    expect(view.status).toBe('ok');
    if (view.status !== 'ok') {
      return;
    }
    const calories = view.fields.find((field) => field.field === 'calories');
    expect(calories?.snapshot).toBe(500);
    expect(calories?.working).toBe(400);
    expect(calories?.conflict).toBe(true);
    const confirmed = await useCase.confirm(catalogEditor, 'food-1', 'calories', 'working');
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
    const result = await editor(store).confirm(catalogEditor, 'food-1', 'calories', 'snapshot');
    expect(result.status).toBe('ok');
    expect(store.current()?.workingValue('calories')).toBe(500);
    expect(store.current()?.isConfirmed('calories')).toBe(true);
  });

  it('XNU-172: the confirmation records the operator and the audit keeps the event', async () => {
    const audit: AuditRow[] = [];
    const store = memoryStore(makeFood({}));
    const result = await editor(store, audit).confirm(catalogEditor, 'food-1', 'calories', 'working');
    expect(result.status).toBe('ok');
    expect(store.current()?.confirmationOf('calories')).toEqual({
      field: 'calories',
      confirmedBy: 'op-1',
      confirmedByEmail: null,
      confirmedAt: null,
    });
    expect(audit).toEqual([{
      operatorId: 'op-1',
      roles: ['catalog editor'],
      action: 'catalog:write',
      target: 'food:food-1:confirm',
      before: null,
      after: null,
      at: new Date('2026-12-15T12:00:00Z'),
      from: '127.0.0.1 test',
      result: 'allowed',
      justification: null,
    }]);
  });

  it('008/T-124 rejects unauthorized, stale and missing glycemic confirmations', async () => {
    const saved = memoryStore(makeFood({}));
    const reply = { value: 48, rank: 'community' as const };
    const support: OperatorContext = { operatorId: 'op-2', roles: ['support'], origin: 'test' };
    expect(await editor(saved).confirmGlycemic(support, 'food-1', reply))
      .toEqual({ status: 'denied' });
    expect(await editor(saved).confirmGlycemic(catalogEditor, 'food-1', reply))
      .toEqual({ status: 'refused', reason: 'glycemicIndex' });
    const changed = { ...saved, confirmGlycemic: async () => true };
    expect((await editor(changed).confirmGlycemic(catalogEditor, 'food-1', reply)).status)
      .toBe('ok');
    expect(await editor(changed).confirmGlycemic(catalogEditor, 'gone', reply))
      .toEqual({ status: 'not_found' });
  });

  it('XNU-172: a role without catalog:write is denied and the audit says rejected', async () => {
    const audit: AuditRow[] = [];
    const store = memoryStore(makeFood({}));
    const support: OperatorContext = { operatorId: 'op-2', roles: ['support'], origin: 'test' };
    const result = await editor(store, audit).confirm(support, 'food-1', 'calories', 'working');
    expect(result).toEqual({ status: 'denied' });
    expect(store.current()?.isConfirmed('calories')).toBe(false);
    expect(audit.map((row) => row.result)).toEqual(['rejected']);
  });

  it('XNU-172: the provenance view shows who confirmed and when', async () => {
    const confirmedAt = new Date('2026-12-10T09:30:00Z');
    const store = memoryStore(makeFood({
      confirmedFields: ['calories'],
      confirmations: [{
        field: 'calories',
        confirmedBy: 'op-9',
        confirmedByEmail: 'editor@xpertminds.dev',
        confirmedAt,
      }],
    }));
    const view = await editor(store).provenance(operator, 'food-1');
    if (view.status !== 'ok') {
      throw new Error('not ok');
    }
    const calories = view.fields.find((field) => field.field === 'calories');
    expect(calories?.confirmed).toBe(true);
    expect(calories?.confirmedBy).toBe('editor@xpertminds.dev');
    expect(calories?.confirmedAt).toEqual(confirmedAt);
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
    const useCase = editor(store);
    expect(await useCase.provenance(member, 'food-1')).toEqual({ status: 'denied' });
    const submitted = await useCase.submitEstimate(operator, 'food-1', {
      nutrient: 'vitaminB9', value: 63, minimum: 50, maximum: 80,
    });
    expect(submitted.status).toBe('ok');
    expect(store.current()?.workingValue('vitaminB9')).toBeNull();
    const accepted = await useCase.acceptEstimate(operator, 'food-1', 'vitaminB9');
    expect(accepted.status).toBe('ok');
    expect(store.current()?.workingValue('vitaminB9')).toBe(63);
    const refused = await useCase.submitEstimate(operator, 'food-1', {
      nutrient: 'vitaminB9', value: 90, minimum: 50, maximum: 80,
    });
    expect(refused.status).toBe('refused');
    const missing = await useCase.provenance(operator, 'gone');
    expect(missing.status).toBe('not_found');
  });

  it('AC-016.2: the catalog editor role cannot open a member diary', () => {
    expect(DiaryAccessPolicy.canReadDiary({ kind: 'operator' }, {
      memberId: 'member-1', hasAccount: true, shareWithOwner: true,
    })).toBe(false);
  });

  it('the provenance view flags gaps and import flags', async () => {
    const store = memoryStore(makeFood({}));
    const view = await editor(store).provenance(operator, 'food-1');
    if (view.status !== 'ok') {
      throw new Error('not ok');
    }
    expect(view.flags).toContain('calorie-mismatch');
    const iron = view.fields.find((field) => field.field === 'iron');
    expect(iron?.gap).toBe(true);
    expect(iron?.snapshot).toBe(-2);
    expect(iron?.working).toBeNull();
    expect(iron?.confirmedBy).toBeNull();
    expect(iron?.confirmedAt).toBeNull();
  });

  it('015/AC-006.1: a published working value shows its table, row, and closest mark', async () => {
    const view = await editor(memoryStore(makeFood({}))).provenance(operator, 'food-1');
    if (view.status !== 'ok') {
      throw new Error('not ok');
    }
    expect(view.fields.find((field) => field.field === 'protein')?.published).toEqual({
      source: 'USDA FoodData Central, SR Legacy, April 2018',
      reference: 'FDC 172224: Cheese, white, queso blanco',
      closest: true,
      note: 'no coalho row',
    });
    // A published value that is no longer the working value names no source.
    expect(view.fields.find((field) => field.field === 'calories')?.published).toBeNull();
    expect(view.fields.find((field) => field.field === 'iron')?.published).toBeNull();
  });

  it('the provenance origin is real evidence: manual without source ids, imported with them (XNU-123)', async () => {
    const manual = await editor(memoryStore(makeFood({})))
      .provenance(operator, 'food-1');
    expect(manual).toMatchObject({ status: 'ok', origin: 'manual' });

    const imported = await editor(memoryStore(makeFood({}), ['row-7']))
      .provenance(operator, 'food-1');
    expect(imported).toMatchObject({ status: 'ok', origin: 'imported' });
  });

  it('estimate writes on a missing food or without a pending estimate are not found', async () => {
    const empty = editor(memoryStore(null));
    expect(await empty.submitEstimate(operator, 'gone', {
      nutrient: 'vitaminB9', value: 63, minimum: 50, maximum: 80,
    })).toEqual({ status: 'not_found' });
    expect(await empty.acceptEstimate(operator, 'gone', 'vitaminB9')).toEqual({ status: 'not_found' });
    const useCase = editor(memoryStore(makeFood({})));
    expect(await useCase.acceptEstimate(operator, 'food-1', 'vitaminB9'))
      .toEqual({ status: 'not_found' });
    expect(await useCase.acceptEstimate(member, 'food-1', 'vitaminB9'))
      .toEqual({ status: 'denied' });
  });

  it('confirm on a missing food is not found', async () => {
    const useCase = editor(memoryStore(null));
    expect(await useCase.confirm(catalogEditor, 'gone', 'calories', 'working'))
      .toEqual({ status: 'not_found' });
  });
});
