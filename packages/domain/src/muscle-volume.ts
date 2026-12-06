import { completedSessions } from './training-records';
import type { RecordSession } from './training-records';

/**
 * Completed work sets per snapshotted primary muscle; warm-up, drop, and failure sets never
 * count (007/FR-004).
 */
export default class MuscleVolume {
  static byMuscle(
    sessions: readonly RecordSession[],
  ): { muscle: string; workSets: number }[] {
    const counts = new Map<string, number>();
    completedSessions(sessions).forEach((session) => {
      session.sets.forEach((set) => {
        if (set.kind !== 'work' || set.primaryMuscle === null) {
          return;
        }
        counts.set(set.primaryMuscle, (counts.get(set.primaryMuscle) ?? 0) + 1);
      });
    });
    return [...counts.entries()]
      .sort((left, right) => left[0].localeCompare(right[0]))
      .map(([muscle, workSets]) => ({ muscle, workSets }));
  }
}
