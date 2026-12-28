import { createHash } from 'node:crypto';
import type { RecipeContent } from '@x-nurse/domain';

/** What tells one version of a recipe from another (037, section 8). */
export default class RecipeVersion {
  /** The content as it is stored: the diets in order, and the phase only on an Atkins recipe. */
  static stored(content: RecipeContent): RecipeContent {
    return {
      name: content.name,
      occasion: content.occasion,
      yieldPortions: content.yieldPortions,
      diets: [...content.diets].sort(),
      phase: content.diets.includes('atkins') ? content.phase : null,
      items: content.items.map(({ foodName, grams }) => ({ foodName, grams })),
      steps: content.steps.map(({ text, minutes }) => ({ text, minutes })),
    };
  }

  /** The same recipe and content always have the same id and fingerprint. */
  static of(recipeId: string, read: RecipeContent): { id: string; fingerprint: string } {
    const content = RecipeVersion.stored(read);
    const fingerprint = RecipeVersion.#sha256(JSON.stringify([
      content.name, content.occasion, content.yieldPortions, content.diets, content.phase,
      content.items.map(({ foodName, grams }) => [foodName, grams]),
      content.steps.map(({ text, minutes }) => [text, minutes]),
    ]));
    const hex = RecipeVersion.#sha256(`${recipeId} ${fingerprint}`);
    const parts = [
      hex.slice(0, 8), hex.slice(8, 12), `8${hex.slice(13, 16)}`, `8${hex.slice(17, 20)}`,
      hex.slice(20, 32),
    ];
    return { id: parts.join('-'), fingerprint };
  }

  static #sha256(value: string): string {
    return createHash('sha256').update(value).digest('hex');
  }
}
