import type {
  CatalogEditor, OperatorSignIn, StackCatalogStore, StackSummary, StackView,
} from '@x-nurse/application';
import { stackControlSchema } from '@x-nurse/contracts';
import type { ApiRequest, ApiResponse } from './router';
import PublicNameGuard from './public-name-guard';
import { asOperator, fail } from './operator-call';

const missing = (): ApiResponse => ({ status: 404, body: { code: 'not_found', fields: [] } });
const slugPattern = /^[a-z0-9]+(-[a-z0-9]+)*$/u;

/**
 * Public stack reads (006/FR-024). The database role already hides an unpublished stack.
 * A guarded name hides the row as well, the same way a product read does.
 * The operator marks a control stack. The mark invents no membership.
 */
export default class StackController {
  readonly #stacks: StackCatalogStore;

  readonly #guard: PublicNameGuard | null;

  readonly #operators: OperatorSignIn;

  readonly #editor: Pick<CatalogEditor, 'canManageHarmControl'>;

  constructor(
    stacks: StackCatalogStore,
    guard: PublicNameGuard | null,
    operators: OperatorSignIn,
    editor: Pick<CatalogEditor, 'canManageHarmControl'>,
  ) {
    this.#editor = editor;
    this.#stacks = stacks;
    this.#guard = guard;
    this.#operators = operators;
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

  mark(request: ApiRequest): Promise<ApiResponse> {
    return asOperator(this.#operators, request, async (operator) => {
      if (!await this.#editor.canManageHarmControl(operator, 'mark')) return fail(403, 'role_denied');
      const slug = request.params?.slug ?? '';
      const input = stackControlSchema.safeParse(request.body);
      if (!slugPattern.test(slug)) return missing();
      if (!input.success) return fail(400, 'validation_failed', ['controlStack']);
      const updated = await this.#stacks.markControl(slug, input.data.controlStack);
      return updated
        ? { status: 200, body: { controlStack: input.data.controlStack } }
        : missing();
    });
  }

  #visible(stack: StackSummary | StackView): boolean {
    if (!this.#guard) {
      return true;
    }
    return !this.#guard.matches(JSON.stringify(stack));
  }
}
