import Epley from './epley';
import ExerciseName from './exercise-name';
import { completedSessions } from './training-records';
import type { PersonalRecordRow, RecordSession } from './training-records';

/**
 * The member's own records (007/FR-004): best load, best reps at that load, and the best Epley
 * estimate, from completed work, drop, and failure sets. Warm-up sets never count.
 */
export default class PersonalRecord {
  static byExercise(sessions: readonly RecordSession[]): PersonalRecordRow[] {
    const rows = new Map<string, PersonalRecordRow>();
    completedSessions(sessions).forEach((session) => {
      session.sets.forEach((set) => {
        if (set.kind === 'warm-up') {
          return;
        }
        const key = ExerciseName.normalize(set.exerciseName);
        const current = rows.get(key) ?? {
          exerciseName: set.exerciseName,
          bestLoadKg: 0,
          bestRepsAtBestLoad: 0,
          bestEstimateKg: null,
        };
        const estimate = Epley.estimate(set.loadKg, set.reps);
        const betterEstimate = estimate !== null
          && (current.bestEstimateKg === null || estimate > current.bestEstimateKg);
        rows.set(key, {
          exerciseName: current.exerciseName,
          bestLoadKg: Math.max(current.bestLoadKg, set.loadKg),
          bestRepsAtBestLoad: set.loadKg >= current.bestLoadKg
            ? Math.max(set.loadKg > current.bestLoadKg ? 0 : current.bestRepsAtBestLoad, set.reps)
            : current.bestRepsAtBestLoad,
          bestEstimateKg: betterEstimate ? estimate : current.bestEstimateKg,
        });
      });
    });
    return [...rows.values()];
  }
}
