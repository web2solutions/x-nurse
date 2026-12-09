import {
  Epley, MuscleVolume, PersonalRecord, PreviousSet,
} from '@x-nurse/domain';

import type { SessionStore } from './training-ports';

export type PreviousSetView = {
  loadKg: number;
  reps: number;
  kind: 'work' | 'warm-up' | 'drop' | 'failure';
  label: 'history';
};

export type RecordView = {
  exerciseName: string;
  bestLoadKg: number;
  bestRepsAtBestLoad: number;
  bestEstimateKg: number | null;
  label: 'estimated';
};

/**
 * History, volume, and records (007/FR-004): derived from the member's own completed sessions
 * only. Drafts are excluded, the previous set is labeled history, and the estimate is labeled
 * estimated. Nothing here writes a target load.
 */
export default class TrainingInsights {
  readonly #sessions: SessionStore;

  constructor(sessions: SessionStore) {
    this.#sessions = sessions;
  }

  /** The member's latest completed set for the exercise, labeled as history (AC-004.1). */
  async previousSet(memberId: string, exerciseName: string): Promise<PreviousSetView | null> {
    const sessions = await this.#sessions.completedSessions(memberId);
    const found = PreviousSet.latest(sessions, exerciseName);
    return found ? { ...found, label: 'history' } : null;
  }

  /**
   * Completed work sets per snapshotted primary muscle (AC-004.2, AC-004.3), plus the work
   * sets no muscle classifies so the screen can tell "no sets" apart from "unclassified sets"
   * (009/FR-008, AC-009.2).
   */
  async volume(memberId: string): Promise<{
    volume: { muscle: string; workSets: number }[];
    unclassifiedWorkSets: number;
  }> {
    const sessions = await this.#sessions.completedSessions(memberId);
    return {
      volume: MuscleVolume.byMuscle(sessions),
      unclassifiedWorkSets: MuscleVolume.unclassifiedWorkSets(sessions),
    };
  }

  /** The member's own records, the estimate labeled estimated (AC-004.4, AC-004.5). */
  async records(memberId: string): Promise<RecordView[]> {
    const sessions = await this.#sessions.completedSessions(memberId);
    return PersonalRecord.byExercise(sessions).map((row) => ({ ...row, label: 'estimated' }));
  }

  /** The bare Epley estimate; null when the reps give no estimate (FR-004). */
  static async estimate(loadKg: number, reps: number): Promise<number | null> {
    return Epley.estimate(loadKg, reps);
  }
}
