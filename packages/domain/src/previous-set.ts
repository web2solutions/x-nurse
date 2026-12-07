import ExerciseName from './exercise-name';
import { completedSessions } from './training-records';
import type { RecordSession, RecordSet } from './training-records';

/** The member's latest completed set for one exercise, shown as history (007/FR-004). */
export default class PreviousSet {
  static latest(
    sessions: readonly RecordSession[],
    exerciseName: string,
  ): { loadKg: number; reps: number; kind: RecordSet['kind'] } | null {
    const wanted = ExerciseName.normalize(exerciseName);
    const ordered = [...completedSessions(sessions)].sort((left, right) => (
      (right.completedAt?.getTime() ?? 0) - (left.completedAt?.getTime() ?? 0)
    ));
    const found = ordered
      .map((session) => [...session.sets]
        .reverse()
        .find((set) => ExerciseName.normalize(set.exerciseName) === wanted))
      .find((set) => set !== undefined);
    return found ? { loadKg: found.loadKg, reps: found.reps, kind: found.kind } : null;
  }
}
