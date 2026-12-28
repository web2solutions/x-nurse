import type { GroupProducts, ProductRecord } from '@x-nurse/application';
import { compoundedProductInputSchema } from '@x-nurse/contracts';
import CustomerGate from './customer-gate';
import type { ApiRequest, ApiResponse } from './router';

const fail = (status: number, code: string, fields: string[] = []): ApiResponse => ({
  status, body: { code, fields },
});

/**
 * The household catalog routes (001/FR-006, decision 0019 item 17; XNU-174). The group reads
 * the published public catalog plus its own compounded products, and the owner creates a
 * compounded product with its formula components; only the group sees it until a catalog
 * editor reviews it in the backoffice.
 */
export default class GroupProductsController {
  readonly #products: GroupProducts;

  readonly #gate: CustomerGate;

  constructor(products: GroupProducts, gate: CustomerGate) {
    this.#products = products;
    this.#gate = gate;
  }

  list(request: ApiRequest): Promise<ApiResponse> {
    return this.#gate.run(request, async (customer) => ({
      status: 200,
      body: {
        products: (await this.#products.household(customer))
          .map((product) => GroupProductsController.#json(product, customer.groupId)),
      },
    }));
  }

  async create(request: ApiRequest): Promise<ApiResponse> {
    const input = compoundedProductInputSchema.safeParse(request.body);
    if (!input.success) {
      return fail(400, 'validation_failed', CustomerGate.fields(input.error.issues));
    }
    return this.#gate.run(request, async (customer) => {
      const result = await this.#products.create(customer, input.data);
      if (result.status === 'ok') {
        return { status: 201, body: GroupProductsController.#json(result.value, customer.groupId) };
      }
      return fail(result.code === 'slug_taken' ? 409 : 422, result.code);
    });
  }

  static #json(product: ProductRecord, groupId: string): Record<string, unknown> {
    return {
      id: product.id,
      slug: product.slug,
      name: product.name,
      type: product.type,
      categoryId: product.categoryId,
      lifecycle: product.lifecycle,
      facts: product.facts,
      texts: product.texts,
      contentOrigin: product.contentOrigin,
      importedAt: product.importedAt ? product.importedAt.toISOString() : null,
      profile: product.profile,
      updatedAt: product.updatedAt.toISOString(),
      publishedAt: product.publishedAt ? product.publishedAt.toISOString() : null,
      compounded: product.compounded,
      visibility: product.visibility,
      // A published formula of another group is public, and who made it is not.
      creatorGroupId: product.creatorGroupId === groupId ? groupId : null,
      reviewedBy: product.reviewedBy,
      reviewedAt: product.reviewedAt ? product.reviewedAt.toISOString() : null,
      components: product.components,
    };
  }
}
