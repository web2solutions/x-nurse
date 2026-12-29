import { describe, expect, it } from 'bun:test';

import Food, { type FoodProps } from './food';
import PublicFoodPage from './public-food-page';

function food(patch: Partial<FoodProps>): Food {
  return new Food({
    id: 'food-1',
    namePt: 'Arroz branco',
    nameEn: 'White rice',
    category: 'Grãos',
    retired: false,
    flags: [],
    servingUnit: 'g',
    servingSizeGrams: 100,
    servingMarkedDefault: true,
    snapshotServingUnit: null,
    snapshotServingSizeGrams: null,
    confirmedFields: [],
    snapshot: {
      calories: 130, protein: 2.7, vitaminC: 0, iron: -2, zinc: null,
    },
    working: {
      calories: 130, protein: 2.7, vitaminC: 0, iron: null, zinc: null,
    },
    ...patch,
  });
}

describe('PublicFoodPage (008/FR-014, T-025)', () => {
  it('AC-014.1: switch off sends noindex, skips the sitemap, and labels the default portion', () => {
    const model = PublicFoodPage.render(food({}), [], false);
    expect(model.found).toBe(true);
    if (!model.found) {
      return;
    }
    expect(model.noindex).toBe(true);
    expect(model.listed).toBe(false);
    const serving = model.fields.find((field) => field.field === 'serving');
    expect(serving?.values).toContainEqual({ kind: 'default', value: '100 g' });
  });

  it('switch off shows every kind of value, each labeled; a zero shows as zero, a null as absent', () => {
    const model = PublicFoodPage.render(food({}), [{
      nutrient: 'zinc', value: 3, minimum: 2, maximum: 4, state: 'pending', label: 'estimate',
    }], false);
    if (!model.found) {
      throw new Error('not found');
    }
    const vitaminC = model.fields.find((field) => field.field === 'vitaminC');
    expect(vitaminC?.values).toEqual([{ kind: 'working', value: 0 }]);
    const iron = model.fields.find((field) => field.field === 'iron');
    expect(iron?.gap).toBe(true);
    expect(iron?.values).toEqual([{ kind: 'snapshot', value: -2 }]);
    const zinc = model.fields.find((field) => field.field === 'zinc');
    expect(zinc?.values).toEqual([{ kind: 'estimate', value: 3 }]);
    const calcium = model.fields.find((field) => field.field === 'calcium');
    expect(calcium).toBeUndefined();
  });

  it('AC-014.4: switch off shows a conflict with both values labeled and noindex', () => {
    const model = PublicFoodPage.render(food({
      flags: ['duplicate-name'],
      confirmedFields: ['protein'],
      working: { calories: 130, protein: 5 },
    }), [], false);
    if (!model.found) {
      throw new Error('not found');
    }
    expect(model.noindex).toBe(true);
    const protein = model.fields.find((field) => field.field === 'protein');
    expect(protein?.conflict).toBe(true);
    expect(protein?.values).toEqual([
      { kind: 'working', value: 5 },
      { kind: 'snapshot', value: 2.7 },
    ]);
  });

  it('AC-014.2: switch on omits unconfirmed fields', () => {
    const model = PublicFoodPage.render(food({
      confirmedFields: ['protein'],
      working: { calories: 130, protein: 5 },
    }), [], true);
    if (!model.found) {
      throw new Error('not found');
    }
    expect(model.noindex).toBe(false);
    expect(model.listed).toBe(true);
    expect(model.fields.map((field) => field.field)).toEqual(['protein']);
    expect(model.fields[0]?.values).toEqual([{ kind: 'confirmed', value: 5 }]);
  });

  it('switch on: a food with no confirmed field opens and is not listed', () => {
    const model = PublicFoodPage.render(food({}), [], true);
    expect(model.found).toBe(true);
    if (!model.found) throw new Error('not found');
    expect(model.listed).toBe(false);
    expect(model.fields).toEqual([]);
    expect(model.scientificName).toBeNull();
  });

  it('switch on: a stored scientific name stays on the open unlisted sheet', () => {
    const model = PublicFoodPage.render(food({ scientificName: 'Oryza sativa' }), [], true);
    expect(model.found).toBe(true);
    if (!model.found) throw new Error('not found');
    expect(model.listed).toBe(false);
    expect(model.scientificName).toBe('Oryza sativa');
    expect(model.fields).toEqual([]);
  });

  it('AC-011.2: a prepared food shows ingredient names and no dish name', () => {
    const model = PublicFoodPage.render(food({
      scientificName: null,
      ingredientScientificNames: ['Triticum aestivum'],
    }), [], true);
    expect(model.found).toBe(true);
    if (!model.found) throw new Error('not found');
    expect(model.scientificName).toBeNull();
    expect(model.ingredientScientificNames).toEqual(['Triticum aestivum']);
  });

  it('023/AC-004.1: the page carries the stored diet review', () => {
    const marked = PublicFoodPage.render(food({ diets: ['vegana', 'dash'] }), [], false);
    const unmarked = PublicFoodPage.render(food({}), [], true);
    expect(marked.found && marked.diets).toEqual(['vegana', 'dash']);
    expect(unmarked.found && unmarked.diets).toBeNull();
  });

  it('AC-014.3: a Suplementos page has no link to a catalog product or a compound', () => {
    const model = PublicFoodPage.render(food({ category: 'Suplementos' }), [], false);
    const serialized = JSON.stringify(model);
    expect(serialized).not.toContain('productId');
    expect(serialized).not.toContain('compound');
    expect(serialized).not.toContain('/produtos/');
  });

  it('AC-014.5: the page carries no source key, no source host, and no raw page', () => {
    const model = PublicFoodPage.render(food({}), [], false);
    const serialized = JSON.stringify(model);
    expect(serialized).not.toContain('sourceId');
    expect(serialized).not.toContain('sourceKey');
    expect(serialized).not.toMatch(/https?:\/\//);
    expect(serialized).not.toContain('rawPage');
  });

  it('a measured serving shows as a working value, never as a default', () => {
    const model = PublicFoodPage.render(food({
      servingMarkedDefault: false, servingUnit: 'g', servingSizeGrams: 30,
    }), [], false);
    if (!model.found) {
      throw new Error('not found');
    }
    const serving = model.fields.find((field) => field.field === 'serving');
    expect(serving?.values).toEqual([{ kind: 'working', value: '30 g' }]);
  });

  it('a one-language food labels the missing Portuguese name as a gap', () => {
    const model = PublicFoodPage.render(food({ namePt: null }), [], false);
    if (!model.found) {
      throw new Error('not found');
    }
    expect(model.nameGaps).toContain('namePt');
    expect(model.nameGaps).not.toContain('nameEn');
  });
});
