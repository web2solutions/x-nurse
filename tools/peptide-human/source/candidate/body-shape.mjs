/** Bounded reference states; composition is qualitative rather than a measured prediction. */
export class ReferenceBodyMapper {
  constructor(profile) { this.profile = profile; }

  smooth(value, low, high) {
    const t = Math.max(0, Math.min(1, (value - low) / (high - low)));
    return t * t * (3 - 2 * t);
  }

  weights(weight, percent) {
    const leanMass = weight * (1 - percent / 100), fatMass = weight * percent / 100;
    const lean = Math.max(-.32, Math.min(.36, Math.sqrt(leanMass / 68) - 1));
    const fat = Math.max(-.26, Math.min(1.05, (fatMass - 12) / 40));
    const soft = this.smooth(percent, 15, 40);
    return { lean, fat, central: soft * (.55 + .45 * Math.max(0, fat)), soft };
  }
}
