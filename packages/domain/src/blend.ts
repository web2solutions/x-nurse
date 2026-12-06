export type BlendPart = { name: string; mass: number };

export const blendModes = ['proportional', 'free'] as const;

export type BlendShares = { perDose: { name: string; quantity: number }[]; total: number };

export class Blend {
  readonly #parts: readonly BlendPart[];

  constructor(parts: readonly BlendPart[]) {
    this.#parts = parts;
  }

  /** The cycle dose is shown as the person typed it; the blend never rewrites it. */
  static shownDose(cycleDose: string): string {
    return cycleDose;
  }

  /** Each component's quantity per dose, in proportion to the anchor component's mass. */
  shares(anchor: string, anchorDose: number): BlendShares {
    const base = this.#parts.find((part) => part.name === anchor)?.mass ?? 0;
    const perDose = this.#parts.map((part) => ({
      name: part.name,
      quantity: base === 0 ? 0 : (part.mass / base) * anchorDose,
    }));
    const total = perDose.reduce((sum, part) => sum + part.quantity, 0);
    return { perDose, total };
  }
}
