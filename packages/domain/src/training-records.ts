/** One set as the record rules read it: the snapshotted fields only. */
export type RecordSet = {
  exerciseName: string;
  primaryMuscle: string | null;
  loadKg: number;
  reps: number;
  kind: 'work' | 'warm-up' | 'drop' | 'failure';
};

export type RecordSession = {
  status: 'draft' | 'completed';
  completedAt: Date | null;
  sets: RecordSet[];
};

export type PersonalRecordRow = {
  exerciseName: string;
  bestLoadKg: number;
  bestRepsAtBestLoad: number;
  bestEstimateKg: number | null;
};

/** Records are computed from completed sessions only (007/FR-004). */
export const completedSessions = (
  sessions: readonly RecordSession[],
): RecordSession[] => sessions.filter((session) => session.status === 'completed');
