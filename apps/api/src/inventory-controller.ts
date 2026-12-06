import type {
  CustomerContext, CustomerSessions, InventoryKeeper, InventoryRecord, InventoryResult,
} from '@x-nurse/application';
import { newItemSchema, reconstituteSchema, useSchema } from '@x-nurse/contracts';
import type { z } from 'zod';
import type { AccessReader } from './auth-controller';
import type { ApiRequest, ApiResponse } from './router';

const fail = (status: number, code: string, fields: string[] = []): ApiResponse => ({
  status, body: { code, fields },
});

type Parsed<T> = { success: true; data: T } | { success: false; error: z.ZodError };

/**
 * Customer inventory routes (XNU-81). The bearer access credential names the account; the
 * account's group scopes every call, and row-level security enforces it in the database.
 */
export default class InventoryController {
  readonly #inventory: InventoryKeeper;

  readonly #sessions: CustomerSessions;

  readonly #readAccess: AccessReader;

  constructor(inventory: InventoryKeeper, sessions: CustomerSessions, readAccess: AccessReader) {
    this.#inventory = inventory;
    this.#sessions = sessions;
    this.#readAccess = readAccess;
  }

  list(request: ApiRequest, archived: boolean): Promise<ApiResponse> {
    return this.#customer(request, async (customer) => ({
      status: 200,
      body: {
        items: (await this.#inventory.list(customer, archived)).map(InventoryController.#json),
      },
    }));
  }

  add(request: ApiRequest): Promise<ApiResponse> {
    return this.#parsed(request, newItemSchema.safeParse(request.body), (customer, input) => (
      this.#inventory.add(customer, input)
    ), 201);
  }

  reconstitute(request: ApiRequest): Promise<ApiResponse> {
    return this.#parsed(request, reconstituteSchema.safeParse(request.body), (customer, input) => (
      this.#inventory.reconstitute(customer, InventoryController.#id(request), input)
    ));
  }

  open(request: ApiRequest): Promise<ApiResponse> {
    return this.#customer(request, async (customer) => InventoryController.#answer(
      await this.#inventory.open(customer, InventoryController.#id(request)),
    ));
  }

  use(request: ApiRequest): Promise<ApiResponse> {
    return this.#parsed(request, useSchema.safeParse(request.body), (customer, input) => (
      this.#inventory.use(customer, InventoryController.#id(request), input.amountMg)
    ));
  }

  finish(request: ApiRequest): Promise<ApiResponse> {
    return this.#customer(request, async (customer) => InventoryController.#answer(
      await this.#inventory.finish(customer, InventoryController.#id(request)),
    ));
  }

  #parsed<T>(
    request: ApiRequest,
    parsed: Parsed<T>,
    work: (customer: CustomerContext, input: T) => Promise<InventoryResult<InventoryRecord>>,
    created = 200,
  ): Promise<ApiResponse> {
    return this.#customer(request, async (customer) => {
      if (!parsed.success) {
        const paths = parsed.error.issues.map((issue) => issue.path.map(String).join('.'));
        const fields = [...new Set(paths)];
        return fail(400, 'validation_failed', fields);
      }
      return InventoryController.#answer(await work(customer, parsed.data), created);
    });
  }

  async #customer(
    request: ApiRequest,
    work: (customer: CustomerContext) => Promise<ApiResponse>,
  ): Promise<ApiResponse> {
    const header = request.headers.authorization ?? '';
    const accountId = header.startsWith('Bearer ') ? this.#readAccess(header.slice(7)) : null;
    const customer = accountId ? await this.#sessions.customer(accountId) : null;
    return customer ? work(customer) : fail(401, 'unauthorized');
  }

  static #id(request: ApiRequest): string {
    return request.params?.id ?? '';
  }

  static #answer(result: InventoryResult<InventoryRecord>, created = 200): ApiResponse {
    if (result.status === 'ok') {
      return { status: created, body: InventoryController.#json(result.value) };
    }
    if (result.status === 'not_found') {
      return fail(404, 'not_found');
    }
    return fail(result.code === 'product_missing' ? 422 : 409, result.code);
  }

  static #json(item: InventoryRecord): Record<string, unknown> {
    return {
      ...item,
      createdAt: item.createdAt.toISOString(),
      finishedAt: item.finishedAt?.toISOString() ?? null,
    };
  }
}
