import Food, { nutrientKeys, type FoodCategory } from './food';
import type { NutrientEstimateRecord } from './nutrient-estimate';

export type PublicFoodValueKind = 'working' | 'snapshot' | 'estimate' | 'confirmed' | 'default';

export type PublicFoodValue = {
  readonly kind: PublicFoodValueKind;
  readonly value: number | string;
};

export type PublicFoodField = {
  readonly field: string;
  readonly values: readonly PublicFoodValue[];
  readonly gap: boolean;
  readonly conflict: boolean;
};

export type PublicFoodPageModel =
  | { readonly found: false }
  | {
    readonly found: true;
    /** True while the launch switch of 007/FR-009 is off (008/FR-014). */
    readonly noindex: boolean;
    /** True only after launch with at least one confirmed field; the sitemap lists it. */
    readonly listed: boolean;
    readonly namePt: string | null;
    readonly nameEn: string | null;
    readonly nameGaps: readonly string[];
    readonly category: FoodCategory;
    readonly fields: readonly PublicFoodField[];
    /** Stored scientific name. Null until a source states one. */
    readonly scientificName: string | null;
    /** Stored glycemic index. Null until a reusable published value exists. */
    readonly glycemicIndex: number | null;
    readonly glycemicCommunity: boolean;
    readonly duplicateName: boolean;
    /** Ingredient scientific names a source stated. Empty when none were stored. */
    readonly ingredientScientificNames: readonly string[];
    /** Diets the food was reviewed as fitting. Null without a review (023/FR-004). */
    readonly diets: readonly string[] | null;
  };

/**
 * The public food page of 008/FR-014 (T-026). While the launch switch is off
 * the page shows every kind of value, each labeled, sends `noindex`, and is
 * absent from the sitemap. When the switch is on, only operator-confirmed
 * fields show. A food with none still opens, and it is not listed. The page never carries a source
 * key, a source host, a raw page, or a link from a Suplementos food to a
 * catalog product.
 */
export default class PublicFoodPage {
  static render(
    food: Food,
    estimates: readonly NutrientEstimateRecord[],
    launched: boolean,
  ): PublicFoodPageModel {
    if (!launched) {
      return PublicFoodPage.renderBeforeLaunch(food, estimates);
    }
    return PublicFoodPage.renderLaunched(food);
  }

  private static renderLaunched(food: Food): PublicFoodPageModel {
    const fields = nutrientKeys
      .filter((key) => food.isConfirmed(key) && food.workingValue(key) !== null)
      .map((key) => ({
        field: key as string,
        values: [{ kind: 'confirmed' as const, value: food.workingValue(key) as number }],
        gap: false,
        conflict: false,
      }));
    return {
      found: true,
      noindex: false,
      listed: fields.length > 0 || (food.glycemicIndex !== null && food.isConfirmed('glycemicIndex')),
      namePt: food.namePt,
      nameEn: food.nameEn,
      nameGaps: PublicFoodPage.nameGaps(food),
      category: food.category,
      fields,
      scientificName: food.scientificName,
      glycemicIndex: food.isConfirmed('glycemicIndex') ? food.glycemicIndex : null,
      glycemicCommunity: food.isConfirmed('glycemicIndex') && food.glycemicCommunity,
      duplicateName: food.flags.includes('duplicate-name'),
      ingredientScientificNames: food.ingredientScientificNames,
      diets: food.diets,
    };
  }

  private static renderBeforeLaunch(
    food: Food,
    estimates: readonly NutrientEstimateRecord[],
  ): PublicFoodPageModel {
    const fields: PublicFoodField[] = [];
    nutrientKeys.forEach((key) => {
      const working = food.workingValue(key);
      const snapshot = food.snapshotValue(key);
      const values: PublicFoodValue[] = [];
      let gap = false;
      let conflict = false;
      if (working !== null) {
        values.push({ kind: 'working', value: working });
        if (snapshot !== null && snapshot !== working) {
          values.push({ kind: 'snapshot', value: snapshot });
          conflict = true;
        }
      } else if (snapshot !== null) {
        values.push({ kind: 'snapshot', value: snapshot });
        gap = true;
      }
      const estimate = estimates.find((entry) => entry.nutrient === key && entry.state === 'pending');
      if (estimate) {
        values.push({ kind: 'estimate', value: estimate.value });
      }
      if (values.length > 0 || gap) {
        fields.push({
          field: key, values, gap, conflict,
        });
      }
    });
    if (food.servingMarkedDefault) {
      fields.push({
        field: 'serving',
        values: [{ kind: 'default', value: `${food.servingSizeGrams ?? 100} g` }],
        gap: false,
        conflict: false,
      });
    } else if (food.servingSizeGrams !== null) {
      fields.push({
        field: 'serving',
        values: [{ kind: 'working', value: `${food.servingSizeGrams} g` }],
        gap: false,
        conflict: false,
      });
    }
    return {
      found: true,
      noindex: true,
      listed: false,
      namePt: food.namePt,
      nameEn: food.nameEn,
      nameGaps: PublicFoodPage.nameGaps(food),
      category: food.category,
      fields,
      scientificName: food.scientificName,
      glycemicIndex: food.glycemicIndex,
      glycemicCommunity: food.glycemicCommunity,
      duplicateName: food.flags.includes('duplicate-name'),
      ingredientScientificNames: food.ingredientScientificNames,
      diets: food.diets,
    };
  }

  /** A one-language food labels the other language as a gap (008 §10). */
  private static nameGaps(food: Food): string[] {
    const gaps: string[] = [];
    if (food.namePt === null) {
      gaps.push('namePt');
    }
    if (food.nameEn === null) {
      gaps.push('nameEn');
    }
    return gaps;
  }
}
