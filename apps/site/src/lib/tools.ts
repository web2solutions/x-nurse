/**
 * Public calculator math (K1–K4). Pure functions; the pages run them in the browser and send
 * nothing anywhere. Every function returns null for inputs that are not finite and positive.
 */
const ok = (...values: number[]) => values.every((v) => Number.isFinite(v) && v > 0);

/** Reads a typed number that may use a comma decimal separator. */
export function num(text: string): number {
  return Number(text.replace(',', '.').trim() || 'NaN');
}

export const syringeScales = [40, 100, 200, 300] as const;
export type SyringeScale = (typeof syringeScales)[number];

/** K1 converter: mass units. */
export function convertMass(value: number, from: 'mg' | 'mcg'): { mg: number; mcg: number } | null {
  if (!ok(value)) return null;
  return from === 'mg' ? { mg: value, mcg: value * 1000 } : { mg: value / 1000, mcg: value };
}

/** K1 converter: international units, from a factor the user reads on the product label. */
export function convertIu(iu: number, iuPerMg: number): { mg: number; mcg: number } | null {
  if (!ok(iu, iuPerMg)) return null;
  const mg = iu / iuPerMg;
  return { mg, mcg: mg * 1000 };
}

/** K1 converter: the same volume on each syringe scale. */
export function scaleUnits(ml: number): Array<{ scale: SyringeScale; units: number }> | null {
  if (!ok(ml)) return null;
  return syringeScales.map((scale) => ({ scale, units: ml * scale }));
}

export type BlendPart = { name: string; mg: number };

/** K1 blend: what a draw of `units` on a U-100 syringe holds of each component. */
export function blendDraw(parts: BlendPart[], waterMl: number, units: number) {
  const valid = parts.filter((p) => ok(p.mg));
  if (!valid.length || !ok(waterMl, units)) return null;
  const ml = units / 100;
  if (ml > waterMl) return null;
  return {
    ml,
    parts: valid.map((p) => ({ name: p.name.trim() || 'Componente', mcg: (p.mg / waterMl) * ml * 1000 })),
  };
}

/** K2 reverse: the amount in a draw of `units` from a vial of `vialMg` mixed in `waterMl`. */
export function reverseDose(
  vialMg: number,
  waterMl: number,
  units: number,
  scale: SyringeScale = 100,
) {
  if (!ok(vialMg, waterMl, units)) return null;
  const ml = units / scale;
  if (ml > waterMl) return null;
  const mcg = (vialMg / waterMl) * ml * 1000;
  return { ml, mcg, dosesPerVial: Math.floor((vialMg * 1000) / mcg + 1e-9) };
}

export type LadderStep = { week: number; date: Date; amount: number };

/** K1 titration ladder written by the user: start, step, every N weeks, up to a ceiling. */
export function titrationLadder(
  start: number,
  step: number,
  everyWeeks: number,
  ceiling: number,
  startDate: Date,
): LadderStep[] | null {
  if (!ok(start, step, everyWeeks, ceiling) || ceiling < start) return null;
  if (Number.isNaN(startDate.getTime())) return null;
  const count = Math.min(Math.floor((ceiling - start) / step + 1e-9) + 1, 52);
  return Array.from({ length: count }, (_, i) => {
    const week = i * Math.round(everyWeeks);
    const date = new Date(startDate);
    date.setDate(date.getDate() + week * 7);
    return { week: week + 1, date, amount: Math.round((start + i * step) * 1000) / 1000 };
  });
}

/** K4: the last day to use a mixed vial. */
export function discardDate(mixed: Date, days: number): Date | null {
  if (!ok(days) || Number.isNaN(mixed.getTime())) return null;
  const date = new Date(mixed);
  date.setDate(date.getDate() + Math.round(days));
  return date;
}

export type LevelSample = { hour: number; level: number };

/**
 * K3: relative amount left from repeated equal doses with first-order elimination. A model,
 * not a measurement: absorption is instant and every dose is 1 unit.
 */
export function accumulation(halfLifeH: number, intervalH: number, doses: number, stepH?: number) {
  if (!ok(halfLifeH, intervalH, doses)) return null;
  const n = Math.min(Math.round(doses), 60);
  const end = intervalH * n + halfLifeH * 4;
  const step = stepH ?? Math.max(end / 240, 1 / 60);
  const k = Math.LN2 / halfLifeH;
  const at = (hour: number) => Array.from({ length: n }, (_, i) => i * intervalH)
    .filter((t) => t <= hour)
    .reduce((sum, t) => sum + Math.exp(-k * (hour - t)), 0);
  const samples: LevelSample[] = Array.from(
    { length: Math.floor(end / step) + 1 },
    (_, i) => ({ hour: i * step, level: at(i * step) }),
  );
  const peaks = Array.from({ length: n }, (_, i) => ({
    dose: i + 1,
    peak: at(i * intervalH),
    trough: at((i + 1) * intervalH - 1e-9),
  }));
  const r = Math.exp(-k * intervalH);
  return {
    samples, peaks, steadyPeak: 1 / (1 - r), ratio: 1 / (1 - r), end,
  };
}
