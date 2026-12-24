/**
 * Leftover food rows from the earlier dual pharmacopoeia import (023/FR-001, FR-012).
 * The public food surfaces match `food_source_ids.source_id`. That key is not the
 * pharmacopoeia `identifier` stored on the supplement.
 */
export default class LeftoverPharmacopoeiaFood {
  static readonly sourceIdPrefix = 'api-i-';

  static isLeftoverSourceId(sourceId: string): boolean {
    return sourceId.startsWith(LeftoverPharmacopoeiaFood.sourceIdPrefix);
  }

  /** True when any stored source id of the food is a leftover pharmacopoeia food key. */
  static matches(sourceIds: readonly string[]): boolean {
    return sourceIds.some((sourceId) => LeftoverPharmacopoeiaFood.isLeftoverSourceId(sourceId));
  }
}
