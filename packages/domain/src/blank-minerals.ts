import type { LoggedNutrientKey, LoggedNutrientValues } from './food';

/**
 * Four minerals that no real food has all at zero. The source of the catalog writes zero for
 * the four when it has no data (014/FR-024).
 */
export const blankMineralKeys = ['calcium', 'phosphorus', 'potassium', 'sodium'] as const;

/** Reads a stored food with its unknown minerals as unknown. The stored value never changes. */
export default class BlankMinerals {
  static isUnknown(values: LoggedNutrientValues, key: LoggedNutrientKey): boolean {
    return (blankMineralKeys as readonly string[]).includes(key)
      && blankMineralKeys.every((mineral) => values[mineral] === 0);
  }
}
