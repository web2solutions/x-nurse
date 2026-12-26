import type { RecipeReviewDetailView } from '@x-nurse/contracts';

export type StepDraft = RecipeReviewDetailView['content']['steps'][number];

/** What an operator was writing about a recipe. */
export type RecipeDraft = {
  kind: 'correct' | 'refuse' | 'edit';
  note: string;
  steps: StepDraft[];
};

const keyOf = (id: string) => `x-nurse.backoffice.recipe-draft.${id}`;

/**
 * Keeps an unsaved note or preparation in this tab, so the end of the session does not lose it
 * (037, section 10). It is saved only when the operator confirms it.
 */
export default class RecipeDrafts {
  static read(id: string): RecipeDraft | null {
    try {
      const found = JSON.parse(sessionStorage.getItem(keyOf(id)) ?? 'null') as RecipeDraft | null;
      return found !== null && typeof found.note === 'string' && Array.isArray(found.steps)
        ? found : null;
    } catch {
      return null;
    }
  }

  static write(id: string, draft: RecipeDraft | null): void {
    try {
      if (draft === null) {
        sessionStorage.removeItem(keyOf(id));
      } else {
        sessionStorage.setItem(keyOf(id), JSON.stringify(draft));
      }
    } catch {
      // A blocked storage keeps the text on the screen only.
    }
  }
}
