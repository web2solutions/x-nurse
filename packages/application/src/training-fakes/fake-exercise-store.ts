import type { ExerciseRecord, ExerciseStore } from '../training-ports';

import { copy } from './helpers';

export default class FakeExerciseStore implements ExerciseStore {
  readonly #exercises = new Map<string, ExerciseRecord>();

  constructor(exercises: ExerciseRecord[] = []) {
    exercises.forEach((exercise) => this.#exercises.set(exercise.id, copy(exercise)));
  }

  async listLibrary(): Promise<ExerciseRecord[]> {
    return [...this.#exercises.values()]
      .filter((exercise) => exercise.retiredAt === null)
      .map(copy);
  }

  async find(id: string): Promise<ExerciseRecord | null> {
    const found = this.#exercises.get(id);
    return found ? copy(found) : null;
  }

  async findByNormalized(normalizedName: string): Promise<ExerciseRecord | null> {
    const found = [...this.#exercises.values()].find(
      (exercise) => exercise.normalizedName === normalizedName,
    );
    return found ? copy(found) : null;
  }

  async save(exercise: ExerciseRecord): Promise<void> {
    this.#exercises.set(exercise.id, copy(exercise));
  }
}
