import type { FoodView } from '@x-nurse/contracts';

/** One food, judged by the diary plate (008, 009/FR-020). */
export class FoodReadiness {
  readonly #food: FoodView;

  constructor(food: FoodView) {
    this.#food = food;
  }

  macroGap(): boolean {
    const { working } = this.#food;
    return working.calories === null
      || working.calories === undefined
      || working.protein === null
      || working.protein === undefined
      || working.carbohydrate === null
      || working.carbohydrate === undefined
      || working.fat === null
      || working.fat === undefined
      || this.#food.servingSizeGrams === null;
  }

  glycemicGap(): boolean {
    return this.#food.glycemicIndex === null;
  }

  unconfirmed(): boolean {
    return this.#food.confirmedFields.length === 0;
  }
}
