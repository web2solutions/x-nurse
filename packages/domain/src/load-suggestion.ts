/**
 * The next-load suggestion rule (007/FR-005): computed only from the member's sets in that
 * session. Let L be the highest work-set load of the exercise. When the line has a rep range
 * and every work set reaches the high end, the suggestion is L plus the member's load step;
 * otherwise it is L. The Epley estimate is never the suggestion.
 */
export default class LoadSuggestion {
  static suggest(
    workSets: readonly { loadKg: number; reps: number }[],
    repHigh: number | null,
    stepKg: number,
  ): number | null {
    if (workSets.length === 0) {
      return null;
    }
    const top = Math.max(...workSets.map((set) => set.loadKg));
    const reached = repHigh !== null && workSets.every((set) => set.reps >= repHigh);
    const suggested = reached ? top + stepKg : top;
    return Math.round(suggested * 1000) / 1000;
  }
}
