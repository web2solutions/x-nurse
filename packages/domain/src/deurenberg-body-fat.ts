import BodyFatGuard, { type BodyFatInputs } from './body-fat-inputs';

/** Deurenberg and others, 1991 (008 §8). BMI is kg/m²; male sex is 1 and female sex is 0. */
export default class DeurenbergBodyFat {
  static compute(inputs: BodyFatInputs): number | null {
    if (inputs.sex === 'other' || inputs.ageYears === null) {
      return null;
    }
    if (inputs.weightKg === null || inputs.weightKg <= 0
      || inputs.heightCm === null || inputs.heightCm <= 0) {
      return null;
    }
    const bmi = inputs.weightKg / ((inputs.heightCm / 100) ** 2);
    const sex = inputs.sex === 'male' ? 1 : 0;
    return BodyFatGuard.shown((1.20 * bmi) + (0.23 * inputs.ageYears) - (10.8 * sex) - 5.4, false);
  }
}
