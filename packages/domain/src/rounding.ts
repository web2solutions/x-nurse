/**
 * Shared rounding for the nutrition rules: halves away from zero (008/FR-005,
 * FR-007, §8). The epsilon nudges only values that floating-point arithmetic
 * left a hair below an exact half.
 */
export default class Rounding {
  static halfAwayFromZero(value: number, decimals: number): number {
    const scale = 10 ** decimals;
    const scaled = Math.abs(value) * scale;
    const nudged = scaled + (Number.EPSILON * Math.max(1, scaled));
    return ((Math.sign(value) || 1) * Math.round(nudged)) / scale;
  }
}
