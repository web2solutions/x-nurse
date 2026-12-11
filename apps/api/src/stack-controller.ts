import type { StackCatalogStore, StackSummary, StackView } from '@x-nurse/application';
import type { ApiResponse } from './router';
import PublicNameGuard from './public-name-guard';

const missing = (): ApiResponse => ({ status: 404, body: { code: 'not_found', fields: [] } });

/**
 * Public stack reads (006/FR-024). The database role already hides an unpublished stack.
 * A guarded name hides the row as well, the same way a product read does.
 */
export default class StackController {
  readonly #stacks: StackCatalogStore;

  readonly #guard: PublicNameGuard | null;

  constructor(stacks: StackCatalogStore, guard: PublicNameGuard | null) {
    this.#stacks = stacks;
    this.#guard = guard;
  }

  async list(): Promise<ApiResponse> {
    const stacks = (await this.#stacks.published()).filter((stack) => this.#visible(stack));
    return { status: 200, body: { stacks } };
  }

  async one(slug: string): Promise<ApiResponse> {
    const stack = await this.#stacks.publishedBySlug(slug);
    if (!stack || !this.#visible(stack)) {
      return missing();
    }
    return { status: 200, body: stack };
  }

  #visible(stack: StackSummary | StackView): boolean {
    if (!this.#guard) {
      return true;
    }
    return !this.#guard.matches(JSON.stringify(stack));
  }
}
