import { Food, type FoodProps, type NutrientEstimateRecord } from '@x-nurse/domain';
import { describe, expect, it } from 'bun:test';

import ShowPublicFood, { type PublicFoodReader } from './show-public-food';

function rice(): Food {
  const props: FoodProps = {
    id: 'food-1',
    namePt: 'Arroz branco',
    nameEn: null,
    category: 'Grãos',
    retired: false,
    flags: [],
    servingUnit: 'g',
    servingSizeGrams: 100,
    servingMarkedDefault: true,
    snapshotServingUnit: null,
    snapshotServingSizeGrams: null,
    confirmedFields: ['calories'],
    snapshot: { calories: 130 },
    working: { calories: 130 },
  };
  return new Food(props);
}

function stubFoods(stored: Food | null): PublicFoodReader {
  return {
    async findById() {
      return stored;
    },
    async pendingEstimates(): Promise<NutrientEstimateRecord[]> {
      return [];
    },
  };
}

function stubSwitch(launched: boolean) {
  return {
    async isLaunched() {
      return launched;
    },
  };
}

describe('ShowPublicFood (008/FR-014, T-026)', () => {
  it('before launch the page is noindex and shows labeled values to a visitor', async () => {
    const model = await new ShowPublicFood(stubFoods(rice()), stubSwitch(false)).show('food-1');
    expect(model.found).toBe(true);
    if (model.found) {
      expect(model.noindex).toBe(true);
      expect(model.listed).toBe(false);
      expect(model.nameGaps).toEqual(['nameEn']);
    }
  });

  it('after launch only confirmed fields show', async () => {
    const model = await new ShowPublicFood(stubFoods(rice()), stubSwitch(true)).show('food-1');
    expect(model.found).toBe(true);
    if (model.found) {
      expect(model.fields.map((field) => field.field)).toEqual(['calories']);
    }
  });

  it('a missing food is not found in either switch state', async () => {
    expect(await new ShowPublicFood(stubFoods(null), stubSwitch(false)).show('gone'))
      .toEqual({ found: false });
    expect(await new ShowPublicFood(stubFoods(null), stubSwitch(true)).show('gone'))
      .toEqual({ found: false });
  });
});
