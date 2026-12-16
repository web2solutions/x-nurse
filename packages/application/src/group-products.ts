import type {
  FormulaComponent, GroupCatalogStore, ProductRecord,
} from './catalog-ports';
import type { CustomerContext } from './inventory-ports';
import type { Clock, IdSource } from './ports';

/** What the person writes to create a compounded product (001/FR-006). */
export type CompoundedProductInput = {
  name: string;
  components: readonly FormulaComponent[];
};

export type GroupProductResult =
  | { status: 'ok'; value: ProductRecord }
  | { status: 'refused'; code: 'slug_taken' | 'category_missing' };

/**
 * Builds the slug of a group product: the formula name slugified, suffixed with the product
 * id's opening so two groups (or two formulas with one name) never collide. The result always
 * matches the catalog slug rule (lowercase letters, digits, and single dashes, at most 120).
 */
export function groupProductSlug(name: string, id: string): string {
  const base = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-+|-+$/gu, '')
    .slice(0, 100)
    .replace(/-+$/u, '');
  const suffix = `-f${id.replace(/-/gu, '').slice(0, 8)}`;
  return `${base === '' ? 'formula' : base}${suffix}`;
}

/**
 * Group-created compounded products (001/FR-006, decision 0019 item 17). The person creates a
 * compounded product with its formula components; it joins the household catalog at once and
 * only the group sees it, until a catalog editor reviews it in the backoffice.
 */
export default class GroupProducts {
  readonly #store: GroupCatalogStore;

  readonly #clock: Clock;

  readonly #ids: IdSource;

  constructor(store: GroupCatalogStore, clock: Clock, ids: IdSource) {
    this.#store = store;
    this.#clock = clock;
    this.#ids = ids;
  }

  /** The household catalog: the published catalog plus the group's own compounded products. */
  household(customer: CustomerContext): Promise<ProductRecord[]> {
    return this.#store.householdProducts(customer.groupId);
  }

  /** Creates the compounded product; visibility starts as `group` with no review record. */
  async create(
    customer: CustomerContext,
    input: CompoundedProductInput,
  ): Promise<GroupProductResult> {
    const id = this.#ids.next();
    const outcome = await this.#store.createCompounded(
      customer.groupId,
      {
        id,
        slug: groupProductSlug(input.name, id),
        name: input.name,
        createdAt: this.#clock.now(),
      },
      input.components,
    );
    if (outcome !== 'created') {
      return { status: 'refused', code: outcome };
    }
    const created = (await this.#store.householdProducts(customer.groupId))
      .find((product) => product.id === id);
    return created
      ? { status: 'ok', value: created }
      : { status: 'refused', code: 'category_missing' };
  }
}
