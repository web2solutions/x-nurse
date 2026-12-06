import BodyFatGuard, { type BodyFatInputs } from './body-fat-inputs';

/**
 * Jackson and Pollock, 1978 (males); Jackson, Pollock, and Ward, 1980
 * (females) (008 §8). A missing site makes the formula absent.
 */
export default class JacksonPollockBodyFat {
  static threeSite(inputs: BodyFatInputs): number | null {
    if (inputs.sex === 'other' || inputs.ageYears === null) {
      return null;
    }
    if (inputs.sex === 'male') {
      const sum = BodyFatGuard.sumOf([inputs.chestMm, inputs.abdomenMm, inputs.thighMm]);
      if (sum === null) {
        return null;
      }
      const density = 1.10938
        - (0.0008267 * sum)
        + (0.0000016 * sum * sum)
        - (0.0002574 * inputs.ageYears);
      return BodyFatGuard.shown(density, true);
    }
    const sum = BodyFatGuard.sumOf([inputs.tricepsMm, inputs.suprailiacMm, inputs.thighMm]);
    if (sum === null) {
      return null;
    }
    const density = 1.0994921
      - (0.0009929 * sum)
      + (0.0000023 * sum * sum)
      - (0.0001392 * inputs.ageYears);
    return BodyFatGuard.shown(density, true);
  }

  static sevenSite(inputs: BodyFatInputs): number | null {
    if (inputs.sex === 'other' || inputs.ageYears === null) {
      return null;
    }
    const sum = BodyFatGuard.sumOf([
      inputs.chestMm,
      inputs.midaxillaryMm,
      inputs.tricepsMm,
      inputs.subscapularMm,
      inputs.abdomenMm,
      inputs.suprailiacMm,
      inputs.thighMm,
    ]);
    if (sum === null) {
      return null;
    }
    const density = inputs.sex === 'male'
      ? 1.112 - (0.00043499 * sum) + (0.00000055 * sum * sum) - (0.00028826 * inputs.ageYears)
      : 1.097 - (0.00046971 * sum) + (0.00000056 * sum * sum) - (0.00012828 * inputs.ageYears);
    return BodyFatGuard.shown(density, true);
  }
}
