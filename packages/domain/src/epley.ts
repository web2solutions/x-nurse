/**
 * The Epley estimate of the one-rep max (007/FR-004): load × (1 + reps / 30) for reps ≥ 1, to
 * one decimal place, halves away from zero. Reps of 0 have no estimate. The estimate never
 * writes a target load.
 */
export default class Epley {
  static estimate(loadKg: number, reps: number): number | null {
    if (!Number.isInteger(reps) || reps < 1 || loadKg < 0) {
      return null;
    }
    const raw = loadKg * (1 + reps / 30);
    const scaled = raw * 10;
    // Half away from zero: Math.round pushes positive halves up, away from zero.
    return (scaled >= 0 ? Math.round(scaled) : -Math.round(-scaled)) / 10;
  }
}
