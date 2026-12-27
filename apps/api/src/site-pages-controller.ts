import type { OperatorSignIn, SitePagesDesk } from '@x-nurse/application';
import { sitePagesActionSchema, type SitePagesView } from '@x-nurse/contracts';
import { answer, asOperator, fail } from './operator-call';
import type { ApiRequest, ApiResponse } from './router';

/** The generated pages of the site, for the super admin and the catalog editor (039/FR-003). */
export default class SitePagesController {
  readonly #desk: SitePagesDesk<SitePagesView>;

  readonly #operators: OperatorSignIn;

  constructor(desk: SitePagesDesk<SitePagesView>, operators: OperatorSignIn) {
    this.#desk = desk;
    this.#operators = operators;
  }

  /** GET /v1/admin/site-pages */
  state(request: ApiRequest): Promise<ApiResponse> {
    return asOperator(this.#operators, request, async (operator) => answer(
      await this.#desk.state(operator),
      ({ state }) => state,
    ));
  }

  /** POST /v1/admin/site-pages — a run over all pages goes on after the answer. */
  act(request: ApiRequest): Promise<ApiResponse> {
    const asked = sitePagesActionSchema.safeParse(request.body);
    if (!asked.success) return Promise.resolve(fail(400, 'validation_failed'));
    return asOperator(this.#operators, request, async (operator) => {
      if (asked.data.scope === 'cache') {
        return answer(await this.#desk.clear(operator), () => ({ status: 'cleared' }));
      }
      const target = asked.data.scope === 'all' ? 'all' : asked.data.path;
      return answer(
        await this.#desk.generate(operator, target),
        () => ({ status: target === 'all' ? 'started' : 'done' }),
        target === 'all' ? 202 : 200,
      );
    });
  }
}
