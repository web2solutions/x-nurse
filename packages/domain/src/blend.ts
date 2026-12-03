export type BlendPart = { name: string; mass: number };

export const blendModes = ['proportional', 'free'] as const;

export function shownDose(cycleDose: string): string {
  return cycleDose;
}

export function blendShares(
  parts: readonly BlendPart[],
  anchor: string,
  anchorDose: number,
): { perDose: { name: string; quantity: number }[]; total: number } {
  const base = parts.find((part) => part.name === anchor)?.mass ?? 0;
  const perDose = parts.map((part) => ({
    name: part.name,
    quantity: base === 0 ? 0 : (part.mass / base) * anchorDose,
  }));
  const total = perDose.reduce((sum, part) => sum + part.quantity, 0);
  return { perDose, total };
}
