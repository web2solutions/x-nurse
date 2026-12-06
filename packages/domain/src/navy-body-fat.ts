import BodyFatGuard, { type BodyFatInputs } from './body-fat-inputs';

/** U.S. Navy, Hodgdon and Beckett, 1984 (008 §8). Logarithms are base 10. */
export default class NavyBodyFat {
  static compute(inputs: BodyFatInputs): number | null {
    if (inputs.sex === 'other' || inputs.heightCm === null || inputs.heightCm <= 0) {
      return null;
    }
    if (inputs.waistCm === null || inputs.neckCm === null) {
      return null;
    }
    if (inputs.sex === 'male') {
      const difference = inputs.waistCm - inputs.neckCm;
      if (difference <= 0) {
        return null;
      }
      const density = 1.0324
        - (0.19077 * Math.log10(difference))
        + (0.15456 * Math.log10(inputs.heightCm));
      return BodyFatGuard.shown(density, true);
    }
    if (inputs.hipCm === null) {
      return null;
    }
    const sum = inputs.waistCm + inputs.hipCm - inputs.neckCm;
    if (sum <= 0) {
      return null;
    }
    const density = 1.29579
      - (0.35004 * Math.log10(sum))
      + (0.22100 * Math.log10(inputs.heightCm));
    return BodyFatGuard.shown(density, true);
  }
}
