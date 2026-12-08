import { ExerciseName, LoadSuggestion } from '@x-nurse/domain';

import type {
  RoutineStore,
  SessionStore,
  TrainingPreferencesStore,
} from './training-ports';

export type SuggestionView = {
  exerciseName: string;
  lineId: string | null;
  suggestedLoadKg: number;
  label: 'suggestion';
};

export type AcceptResult =
  | { status: 'ok'; value: { lineId: string; targetLoadKg: number } }
  | { status: 'not_found' };

const sameName = (left: string, right: string): boolean => (
  ExerciseName.normalize(left) === ExerciseName.normalize(right)
);

export const defaultLoadStepKg = 2.5;

function workSetsName(
  sets: readonly { exerciseName: string; kind: string }[],
  normalized: string,
): string {
  return sets.find(
    (set) => set.kind === 'work' && ExerciseName.normalize(set.exerciseName) === normalized,
  )?.exerciseName ?? normalized;
}

/**
 * Suggestions after a completed session (007/FR-005, XNU-130). One per exercise with a
 * work set, computed from that member's session only. Completing applies each suggestion
 * that has a routine line; there is no separate accept step. Epley is not this number.
 * A free session has no line, so nothing is written. Dismissing does not write a target.
 */
export default class SuggestionBox {
  readonly #sessions: SessionStore;

  readonly #routines: RoutineStore;

  readonly #preferences: TrainingPreferencesStore;

  constructor(
    sessions: SessionStore,
    routines: RoutineStore,
    preferences: TrainingPreferencesStore,
  ) {
    this.#sessions = sessions;
    this.#routines = routines;
    this.#preferences = preferences;
  }

  /** The suggestions of one completed session; a draft or another member's session has none. */
  async forSession(memberId: string, sessionId: string): Promise<SuggestionView[]> {
    const session = await this.#sessions.find(memberId, sessionId);
    if (!session || session.status !== 'completed') {
      return [];
    }
    const preferences = await this.#preferences.read(memberId);
    const step = preferences?.loadStepKg ?? defaultLoadStepKg;
    const lines = await this.#routineLines(memberId, session.routineId, session.routineDayId);
    const byExercise = new Map<string, { loadKg: number; reps: number }[]>();
    session.sets.forEach((set) => {
      if (set.kind !== 'work') {
        return;
      }
      const key = ExerciseName.normalize(set.exerciseName);
      byExercise.set(key, [...(byExercise.get(key) ?? []), { loadKg: set.loadKg, reps: set.reps }]);
    });
    return [...byExercise.entries()].flatMap(([key, workSets]) => {
      const line = lines.get(key) ?? null;
      const suggested = LoadSuggestion.suggest(workSets, line?.repHigh ?? null, step);
      if (suggested === null) {
        return [];
      }
      return [{
        exerciseName: line?.exerciseName ?? workSetsName(session.sets, key),
        lineId: line?.id ?? null,
        suggestedLoadKg: suggested,
        label: 'suggestion' as const,
      }];
    });
  }

  /**
   * Writes every suggestion that the member's history supports onto the routine line
   * (XNU-130). A line the history does not support is absent, so nothing is invented.
   */
  async apply(memberId: string, sessionId: string): Promise<SuggestionView[]> {
    const suggestions = await this.forSession(memberId, sessionId);
    await suggestions.reduce(async (previous, suggestion) => {
      await previous;
      if (suggestion.lineId !== null) {
        await this.#routines.setTargetLoad(memberId, suggestion.lineId, suggestion.suggestedLoadKg);
      }
    }, Promise.resolve());
    return suggestions;
  }

  /** Accepting writes the same target apply already writes. An older client stays valid. */
  async accept(
    memberId: string,
    sessionId: string,
    exerciseName: string,
  ): Promise<AcceptResult> {
    const suggestions = await this.forSession(memberId, sessionId);
    const found = suggestions.find(
      (suggestion) => sameName(suggestion.exerciseName, exerciseName),
    );
    if (!found || found.lineId === null) {
      return { status: 'not_found' };
    }
    const written = await this.#routines.setTargetLoad(
      memberId,
      found.lineId,
      found.suggestedLoadKg,
    );
    if (!written) {
      return { status: 'not_found' };
    }
    return { status: 'ok', value: { lineId: found.lineId, targetLoadKg: found.suggestedLoadKg } };
  }

  /** Dismissing never writes anything; the target stays as it was (AC-005.4). */
  async dismiss(
    memberId: string,
    sessionId: string,
    exerciseName: string,
  ): Promise<{ status: 'ok' } | { status: 'not_found' }> {
    const suggestions = await this.forSession(memberId, sessionId);
    const found = suggestions.some(
      (suggestion) => sameName(suggestion.exerciseName, exerciseName),
    );
    return found ? { status: 'ok' } : { status: 'not_found' };
  }

  async #routineLines(
    memberId: string,
    routineId: string | null,
    routineDayId: string | null,
  ): Promise<Map<string, { id: string; exerciseName: string; repHigh: number }>> {
    const lines = new Map<string, { id: string; exerciseName: string; repHigh: number }>();
    if (!routineId || !routineDayId) {
      return lines;
    }
    const routine = await this.#routines.find(memberId, routineId);
    const day = routine?.days.find((candidate) => candidate.id === routineDayId);
    day?.lines.forEach((line) => {
      lines.set(ExerciseName.normalize(line.exerciseName), {
        id: line.id, exerciseName: line.exerciseName, repHigh: line.repHigh,
      });
    });
    return lines;
  }
}
