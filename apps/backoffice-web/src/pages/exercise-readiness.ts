import type { AdminExercise } from '@x-nurse/contracts';

/** One exercise, judged by what the member plan copies. */
export class ExerciseReadiness {
  readonly #exercise: AdminExercise;

  constructor(exercise: AdminExercise) {
    this.#exercise = exercise;
  }

  muscleGap(): boolean {
    return !this.#exercise.muscleConfirmed;
  }
}
