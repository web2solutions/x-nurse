/**
 * Exercise name normalization (007 §8): lowercase, collapsed whitespace, hyphens as spaces.
 * A shared stem is not the same exercise.
 */
export default class ExerciseName {
  static normalize(name: string): string {
    return name.trim().toLowerCase().replace(/-/gu, ' ').replace(/\s+/gu, ' ');
  }
}
