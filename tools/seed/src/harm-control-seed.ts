import type { SourcedHarmControlContext } from '@x-nurse/adapters';

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;

const words = (value: unknown, limit: number): value is string => (
  typeof value === 'string' && value.trim() !== '' && value.length <= limit
);
const optional = (value: unknown): value is string | null => value === null || words(value, 160);

/**
 * Reads the sourced harm-control contexts (023/FR-007, FR-010). Each row names an item, the
 * collateral it is used for, and the stored fact that says so. A row carries no mitigation:
 * the seed never writes one.
 */
export default class HarmControlSeed {
  static load(payload: unknown): SourcedHarmControlContext[] {
    if (!Array.isArray(payload)) {
      throw new Error('the harm-control file is not a list');
    }
    return payload.map((row, index) => HarmControlSeed.#row(row, index));
  }

  static #row(row: unknown, index: number): SourcedHarmControlContext {
    const {
      productSlug, collateral, cycle, complaint, sex, source,
    } = (row ?? {}) as Record<string, unknown>;
    if (typeof productSlug !== 'string' || !slugPattern.test(productSlug)
      || !words(collateral, 160) || !optional(cycle) || !optional(complaint)
      || (sex !== null && sex !== 'female' && sex !== 'male')) {
      throw new Error(`harm-control row ${index} is not a context`);
    }
    if (!words(source, 400)) {
      throw new Error(`harm-control row ${index} has no source`);
    }
    return {
      productSlug, collateral, cycle, complaint, sex, source,
    };
  }
}
