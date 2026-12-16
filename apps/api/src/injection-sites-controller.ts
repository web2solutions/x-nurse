import type { InjectionSites } from '@x-nurse/application';
import { addInjectionSiteSchema } from '@x-nurse/contracts';
import CustomerGate from './customer-gate';
import type { ApiRequest, ApiResponse } from './router';

const fail = (status: number, code: string, fields: string[] = []): ApiResponse => ({
  status, body: { code, fields },
});

/**
 * The member's injection sites (001/FR-044, AC-044.1; decision 0019 item 18, XNU-175). The
 * eight initial sites belong to the system and are the same for everyone; a site a person adds
 * belongs to that member, so the rotation of a dose follows the body of the member the cycle
 * belongs to. Both routes run with the member scope: a linked member manages their own sites.
 */
export default class InjectionSitesController {
  readonly #sites: InjectionSites;

  readonly #gate: CustomerGate;

  constructor(sites: InjectionSites, gate: CustomerGate) {
    this.#sites = sites;
    this.#gate = gate;
  }

  list(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => ({
      status: 200, body: { sites: await this.#sites.list(customer) },
    }), 'member');
  }

  add(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => {
      const input = addInjectionSiteSchema.safeParse(request.body);
      if (!input.success) {
        return fail(400, 'validation_failed', CustomerGate.fields(input.error.issues));
      }
      const result = await this.#sites.add(customer, input.data.label);
      if (result.status === 'refused') {
        return fail(409, result.code);
      }
      return { status: 201, body: result.value };
    }, 'member');
  }
}
