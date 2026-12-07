import {
  Food, PublicFoodPage, type NutrientEstimateRecord, type PublicFoodPageModel,
} from '@x-nurse/domain';

/** Reads one catalog food for the public page (008/FR-014). */
export interface PublicFoodReader {
  findById(id: string): Promise<Food | null>;
  pendingEstimates(foodId: string): Promise<NutrientEstimateRecord[]>;
}

/**
 * The launch switch of 007/FR-009, shared with this spec (008 §8).
 * Integration point: spec 007 (agent F4) supplies the stored switch and its
 * super-admin toggle; this port is the seam the wiring lands on once 007/T-016
 * merges. Until then any adapter answering this interface works.
 */
export interface LaunchSwitchPort {
  isLaunched(): Promise<boolean>;
}

/**
 * Serves the public food page (008/FR-014, T-026). A visitor without an
 * account can open it; the page model carries the indexing state and every
 * value labeled by kind.
 */
export default class ShowPublicFood {
  private readonly foods: PublicFoodReader;

  private readonly launchSwitch: LaunchSwitchPort;

  constructor(foods: PublicFoodReader, launchSwitch: LaunchSwitchPort) {
    this.foods = foods;
    this.launchSwitch = launchSwitch;
  }

  async show(foodId: string): Promise<PublicFoodPageModel> {
    const food = await this.foods.findById(foodId);
    if (food === null) {
      return { found: false };
    }
    const [estimates, launched] = await Promise.all([
      this.foods.pendingEstimates(foodId),
      this.launchSwitch.isLaunched(),
    ]);
    return PublicFoodPage.render(food, estimates, launched);
  }
}
